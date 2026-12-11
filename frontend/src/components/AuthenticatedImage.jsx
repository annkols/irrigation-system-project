import { useEffect, useRef, useState } from "react";

export default function AuthenticatedImage({
  src,
  onImageClick,
  onRequestError,
  preserveOnError = false,
  ...imageProps
}) {
  const [objectUrl, setObjectUrl] = useState(null);
  const onRequestErrorRef = useRef(onRequestError);

  useEffect(() => {
    onRequestErrorRef.current = onRequestError;
  }, [onRequestError]);

  useEffect(() => {
    if (!src) return undefined;

    const controller = new AbortController();
    let currentObjectUrl = null;

    const loadImage = async () => {
      try {
        const token = localStorage.getItem("token");
        const response = await fetch(src, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));

        const blob = await response.blob();
        currentObjectUrl = URL.createObjectURL(blob);
        setObjectUrl(currentObjectUrl);
      } catch (error) {
        if (error.name !== "AbortError") {
          if (!preserveOnError) setObjectUrl(null);
          onRequestErrorRef.current?.(error);
        }
      }
    };

    loadImage();

    return () => {
      controller.abort();
      if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    };
  }, [preserveOnError, src]);

  return (
    <img
      {...imageProps}
      src={objectUrl || undefined}
      onClick={objectUrl && onImageClick ? () => onImageClick(objectUrl) : undefined}
    />
  );
}
