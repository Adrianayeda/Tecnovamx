import React, { createContext, useContext, useEffect, useState } from "react";
import * as faceapi from "face-api.js";

interface FaceApiContextType {
  isLoaded: boolean;
  error: string | null;
}

const FaceApiContext = createContext<FaceApiContextType>({ isLoaded: false, error: null });

export const useFaceApi = () => useContext(FaceApiContext);

const MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@latest/model/";

export const FaceApiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadModels = async () => {
      try {
        await Promise.all([
          faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        ]);
        setIsLoaded(true);
      } catch (err) {
        console.error("Failed to load face-api models", err);
        setError("Failed to load biometric models. Please check your connection.");
      }
    };

    loadModels();
  }, []);

  return (
    <FaceApiContext.Provider value={{ isLoaded, error }}>
      {children}
    </FaceApiContext.Provider>
  );
};
