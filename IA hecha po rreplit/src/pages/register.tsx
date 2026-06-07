import { useState, useRef, useEffect } from "react";
import * as faceapi from "face-api.js";
import { useCreatePerson } from "@workspace/api-client-react";
import { Camera, UserPlus, Save, RotateCcw, AlertTriangle } from "lucide-react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";

export function Register() {
  const [_, setLocation] = useLocation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  const [hasCamera, setHasCamera] = useState(false);
  const [step, setStep] = useState<"camera" | "form">("camera");
  const [error, setError] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  
  // Captured data
  const [photoData, setPhotoData] = useState<string | null>(null);
  const [faceDescriptor, setFaceDescriptor] = useState<number[] | null>(null);
  
  // Form state
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [description, setDescription] = useState("");

  const queryClient = useQueryClient();
  const createPerson = useCreatePerson({
     mutation: {
        onSuccess: () => {
           queryClient.invalidateQueries({ queryKey: ['/api/people'] });
           queryClient.invalidateQueries({ queryKey: ['/api/people/stats'] });
           setLocation("/people");
        }
     }
  });

  // Setup camera
  useEffect(() => {
    let stream: MediaStream | null = null;
    
    if (step === "camera") {
       async function setupCamera() {
         try {
           stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
           if (videoRef.current) {
             videoRef.current.srcObject = stream;
             setHasCamera(true);
           }
         } catch (err) {
           setError("Could not access camera.");
         }
       }
       setupCamera();
    }
    
    return () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [step]);

  const captureAndExtract = async () => {
     if (!videoRef.current || !hasCamera) return;
     setIsExtracting(true);
     setError(null);
     
     try {
        const video = videoRef.current;
        const detection = await faceapi
          .detectSingleFace(video, new faceapi.SsdMobilenetv1Options())
          .withFaceLandmarks()
          .withFaceDescriptor();
          
        if (!detection) {
           setError("No face detected. Please face the camera directly.");
           setIsExtracting(false);
           return;
        }
        
        // Capture photo
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (ctx) {
           ctx.drawImage(video, 0, 0);
           setPhotoData(canvas.toDataURL("image/jpeg"));
        }
        
        setFaceDescriptor(Array.from(detection.descriptor));
        setStep("form");
     } catch (err) {
        setError("Error extracting biometrics.");
     } finally {
        setIsExtracting(false);
     }
  };

  const handleSubmit = (e: React.FormEvent) => {
     e.preventDefault();
     if (!name || !faceDescriptor) return;
     
     createPerson.mutate({
        data: {
           name,
           role: role || undefined,
           description: description || undefined,
           photoUrl: photoData || undefined,
           faceDescriptor
        }
     });
  };

  return (
    <div className="flex-1 flex flex-col p-6 max-w-4xl mx-auto w-full h-full overflow-auto">
      <div className="mb-8">
        <h2 className="text-2xl font-mono uppercase tracking-widest text-foreground flex items-center gap-3">
          <UserPlus className="w-6 h-6 text-primary" /> Register Target
        </h2>
        <div className="flex items-center gap-2 mt-4 font-mono text-sm">
           <div className={`px-3 py-1 rounded border ${step === 'camera' ? 'bg-primary/20 text-primary border-primary' : 'bg-card text-muted-foreground border-border'}`}>1. BIOMETRIC CAPTURE</div>
           <div className="w-4 h-[1px] bg-border" />
           <div className={`px-3 py-1 rounded border ${step === 'form' ? 'bg-primary/20 text-primary border-primary' : 'bg-card text-muted-foreground border-border'}`}>2. PROFILE DATA</div>
        </div>
      </div>

      <div className="flex-1 flex items-start justify-center">
         {step === "camera" && (
            <div className="w-full max-w-2xl bg-card border border-border rounded-lg p-6 flex flex-col gap-6">
               <div className="relative aspect-video bg-black rounded-lg overflow-hidden border-2 border-border flex items-center justify-center">
                  {!hasCamera && !error && <div className="text-muted-foreground font-mono animate-pulse">Initializing Camera...</div>}
                  {error && (
                     <div className="text-destructive font-mono flex flex-col items-center gap-2">
                        <AlertTriangle className="w-8 h-8" />
                        <span>{error}</span>
                     </div>
                  )}
                  <video 
                     ref={videoRef} 
                     autoPlay 
                     muted 
                     playsInline
                     className="absolute inset-0 w-full h-full object-cover object-center grayscale contrast-125"
                  />
                  <div className="absolute inset-0 border-4 border-primary/20 pointer-events-none" />
                  
                  {/* Face guide */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                     <div className="w-48 h-64 border-2 border-dashed border-primary/50 rounded-[100%] opacity-50" />
                  </div>
               </div>
               
               <button
                  onClick={captureAndExtract}
                  disabled={!hasCamera || isExtracting}
                  className="w-full bg-primary text-primary-foreground font-mono uppercase py-4 rounded-md font-bold tracking-widest hover:bg-primary/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
               >
                  {isExtracting ? (
                     <><RotateCcw className="w-5 h-5 animate-spin" /> EXTRACTING BIOMETRICS...</>
                  ) : (
                     <><Camera className="w-5 h-5" /> INITIATE CAPTURE</>
                  )}
               </button>
            </div>
         )}

         {step === "form" && (
            <form onSubmit={handleSubmit} className="w-full max-w-3xl flex gap-8">
               <div className="w-1/3 flex flex-col gap-4">
                  <div className="bg-card border border-border p-2 rounded-lg">
                     <div className="aspect-square bg-background rounded border border-border overflow-hidden mb-2">
                        {photoData && <img src={photoData} alt="Captured" className="w-full h-full object-cover grayscale contrast-125" />}
                     </div>
                     <div className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-1 rounded text-center">
                        VECTOR_DIM: 128
                     </div>
                  </div>
                  
                  <button
                     type="button"
                     onClick={() => setStep("camera")}
                     className="w-full text-sm font-mono uppercase text-muted-foreground border border-border hover:bg-muted py-2 rounded transition-colors"
                  >
                     RECAPTURE
                  </button>
               </div>
               
               <div className="w-2/3 space-y-6">
                  <div className="space-y-4 bg-card border border-border p-6 rounded-lg">
                     <div className="space-y-2">
                        <label className="text-xs font-mono text-primary uppercase">Full Name *</label>
                        <input 
                           required
                           type="text" 
                           value={name}
                           onChange={(e) => setName(e.target.value)}
                           className="w-full bg-background border border-border rounded px-4 py-2 font-mono text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all uppercase"
                           placeholder="JANE DOE"
                        />
                     </div>
                     
                     <div className="space-y-2">
                        <label className="text-xs font-mono text-muted-foreground uppercase">Role / Designation</label>
                        <input 
                           type="text" 
                           value={role}
                           onChange={(e) => setRole(e.target.value)}
                           className="w-full bg-background border border-border rounded px-4 py-2 font-mono text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all uppercase"
                           placeholder="ENGINEER"
                        />
                     </div>
                     
                     <div className="space-y-2">
                        <label className="text-xs font-mono text-muted-foreground uppercase">Notes</label>
                        <textarea 
                           value={description}
                           onChange={(e) => setDescription(e.target.value)}
                           rows={4}
                           className="w-full bg-background border border-border rounded px-4 py-2 font-mono text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-none uppercase"
                           placeholder="ADDITIONAL CLEARANCE INFO..."
                        />
                     </div>
                  </div>
                  
                  <button
                     type="submit"
                     disabled={createPerson.isPending || !name}
                     className="w-full bg-primary text-primary-foreground font-mono uppercase py-4 rounded-md font-bold tracking-widest hover:bg-primary/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                  >
                     {createPerson.isPending ? (
                        <><RotateCcw className="w-5 h-5 animate-spin" /> COMMITTING TO DB...</>
                     ) : (
                        <><Save className="w-5 h-5" /> SAVE PROFILE</>
                     )}
                  </button>
               </div>
            </form>
         )}
      </div>
    </div>
  );
}
