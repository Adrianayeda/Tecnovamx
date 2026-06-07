import { useEffect, useRef, useState } from "react";
import * as faceapi from "face-api.js";
import { useListPeople } from "@workspace/api-client-react";
import { User, ShieldAlert, Crosshair, UserPlus } from "lucide-react";
import { Link } from "wouter";

export function Home() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hasCamera, setHasCamera] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const { data: people } = useListPeople({ query: { queryKey: ['/api/people'] } });
  
  const [recognizedPersonId, setRecognizedPersonId] = useState<number | null>(null);
  const [matchDistance, setMatchDistance] = useState<number | null>(null);

  // Setup camera
  useEffect(() => {
    let stream: MediaStream | null = null;
    
    async function setupCamera() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setHasCamera(true);
        }
      } catch (err) {
        console.error("Camera error", err);
        setError("Could not access camera. Please allow permissions.");
      }
    }
    
    setupCamera();
    
    return () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  // Face detection loop
  useEffect(() => {
    if (!hasCamera || !people) return;
    let isActive = true;
    let frameId: number;

    const labeledDescriptors = people
      .filter(p => p.faceDescriptor && p.faceDescriptor.length === 128)
      .map(p => new faceapi.LabeledFaceDescriptors(
        String(p.id),
        [new Float32Array(p.faceDescriptor)]
      ));

    const matcher = labeledDescriptors.length > 0 ? new faceapi.FaceMatcher(labeledDescriptors, 0.6) : null;

    async function detect() {
      if (!isActive || !videoRef.current || !canvasRef.current) return;
      
      const video = videoRef.current;
      if (video.paused || video.ended) {
        frameId = requestAnimationFrame(detect);
        return;
      }

      try {
        const detections = await faceapi
          .detectAllFaces(video, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
          .withFaceLandmarks()
          .withFaceDescriptors();

        const displaySize = { width: video.videoWidth, height: video.videoHeight };
        
        if (displaySize.width > 0 && displaySize.height > 0) {
          faceapi.matchDimensions(canvasRef.current, displaySize);
          const resized = faceapi.resizeResults(detections, displaySize);
          
          const ctx = canvasRef.current.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, displaySize.width, displaySize.height);
            
            let bestMatchId: number | null = null;
            let bestMatchDist: number = 1;

            resized.forEach(d => {
              const box = d.detection.box;
              
              let label = "UNKNOWN";
              let color = "#ff0000"; // Red for unknown
              
              if (matcher) {
                const match = matcher.findBestMatch(d.descriptor);
                if (match.label !== 'unknown') {
                  label = match.label;
                  color = "#00ffff"; // Cyan for recognized
                  
                  const id = parseInt(match.label);
                  if (match.distance < bestMatchDist) {
                    bestMatchDist = match.distance;
                    bestMatchId = id;
                  }
                }
              }
              
              ctx.strokeStyle = color;
              ctx.lineWidth = 2;
              ctx.strokeRect(box.x, box.y, box.width, box.height);
              
              // Draw corners for cyber aesthetic
              const length = 20;
              ctx.beginPath();
              // Top left
              ctx.moveTo(box.x, box.y + length);
              ctx.lineTo(box.x, box.y);
              ctx.lineTo(box.x + length, box.y);
              // Top right
              ctx.moveTo(box.x + box.width - length, box.y);
              ctx.lineTo(box.x + box.width, box.y);
              ctx.lineTo(box.x + box.width, box.y + length);
              // Bottom right
              ctx.moveTo(box.x + box.width, box.y + box.height - length);
              ctx.lineTo(box.x + box.width, box.y + box.height);
              ctx.lineTo(box.x + box.width - length, box.y + box.height);
              // Bottom left
              ctx.moveTo(box.x + length, box.y + box.height);
              ctx.lineTo(box.x, box.y + box.height);
              ctx.lineTo(box.x, box.y + box.height - length);
              ctx.stroke();

              // Draw landmarks
              ctx.fillStyle = color;
              d.landmarks.positions.forEach(pt => {
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 1.5, 0, 2 * Math.PI);
                ctx.fill();
              });
            });

            if (bestMatchId) {
               setRecognizedPersonId(bestMatchId);
               setMatchDistance(bestMatchDist);
            } else {
               setRecognizedPersonId(null);
            }
          }
        }
      } catch (e) {
        // ignore errors during loop
      }

      frameId = requestAnimationFrame(detect);
    }

    videoRef.current.addEventListener('play', () => {
      frameId = requestAnimationFrame(detect);
    });

    return () => {
      isActive = false;
      cancelAnimationFrame(frameId);
    };
  }, [hasCamera, people]);

  const matchedPerson = people?.find(p => p.id === recognizedPersonId);

  return (
    <div className="flex-1 flex p-6 gap-6 h-full">
      {/* Main Feed */}
      <div className="flex-1 flex flex-col gap-4 min-w-0">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-mono uppercase tracking-widest text-primary flex items-center gap-2">
            <Crosshair className="w-5 h-5" /> Live Surveillance
          </h2>
          <div className="text-xs font-mono px-3 py-1 bg-primary/10 text-primary border border-primary/20 rounded">
            FEED: ACTIVE
          </div>
        </div>

        <div className="flex-1 relative rounded-lg border-2 border-border overflow-hidden bg-black shadow-[0_0_30px_rgba(0,0,0,0.5)] flex items-center justify-center group" ref={containerRef}>
          {error ? (
             <div className="text-destructive font-mono text-center flex flex-col items-center gap-2">
                <ShieldAlert className="w-12 h-12" />
                <span>{error}</span>
             </div>
          ) : (
            <>
              <video 
                ref={videoRef} 
                autoPlay 
                muted 
                playsInline
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <canvas 
                ref={canvasRef} 
                className="absolute inset-0 w-full h-full object-cover object-center z-10"
              />
              <div className="scanner-line z-20 pointer-events-none opacity-50" />
              
              <div className="absolute top-4 left-4 z-30 font-mono text-xs text-primary/70 pointer-events-none">
                REC <span className="inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse ml-1" />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Side Panel */}
      <div className="w-80 flex flex-col gap-4">
         <div className="bg-card border border-border rounded-lg p-4 flex flex-col gap-4 h-full relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-primary to-transparent opacity-50" />
            
            <h3 className="font-mono text-sm text-muted-foreground uppercase border-b border-border pb-2">Target Profile</h3>
            
            {matchedPerson ? (
               <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-300">
                  <div className="relative w-full aspect-square rounded overflow-hidden border border-primary bg-background">
                     {matchedPerson.photoUrl ? (
                        <img src={matchedPerson.photoUrl} alt={matchedPerson.name} className="w-full h-full object-cover grayscale brightness-150 contrast-125 mix-blend-screen" />
                     ) : (
                        <div className="w-full h-full flex items-center justify-center bg-primary/5 text-primary text-6xl font-mono">
                           {matchedPerson.name.charAt(0)}
                        </div>
                     )}
                     <div className="absolute inset-0 bg-primary/10 mix-blend-overlay" />
                     <div className="absolute bottom-2 right-2 px-2 py-1 bg-black/80 font-mono text-xs text-primary border border-primary/30 rounded backdrop-blur-sm">
                        MATCH: {((1 - (matchDistance || 0)) * 100).toFixed(1)}%
                     </div>
                  </div>

                  <div className="space-y-3">
                     <div>
                        <div className="text-xs font-mono text-muted-foreground">NAME</div>
                        <div className="text-lg font-bold text-foreground font-mono uppercase truncate">{matchedPerson.name}</div>
                     </div>
                     
                     {matchedPerson.role && (
                        <div>
                           <div className="text-xs font-mono text-muted-foreground">ROLE</div>
                           <div className="text-sm text-primary font-mono bg-primary/10 border border-primary/20 px-2 py-1 rounded inline-block">{matchedPerson.role}</div>
                        </div>
                     )}
                     
                     {matchedPerson.description && (
                        <div>
                           <div className="text-xs font-mono text-muted-foreground mb-1">NOTES</div>
                           <div className="text-sm text-muted-foreground font-mono whitespace-pre-wrap">{matchedPerson.description}</div>
                        </div>
                     )}
                  </div>
               </div>
            ) : (
               <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                  <User className="w-12 h-12 opacity-20" />
                  <p className="font-mono text-sm uppercase">No Target Identified</p>
               </div>
            )}
            
            <div className="mt-auto pt-4 border-t border-border">
               <Link href="/register" className="w-full flex items-center justify-center gap-2 bg-primary/10 hover:bg-primary/20 text-primary border border-primary/50 py-3 rounded-md font-mono text-sm uppercase transition-colors">
                  <UserPlus className="w-4 h-4" /> Register New Target
               </Link>
            </div>
         </div>
      </div>
    </div>
  );
}
