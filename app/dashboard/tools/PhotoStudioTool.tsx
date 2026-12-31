"use client";

import CropResizeTool from "./CropResizeTool";

interface PhotoStudioToolProps {
  onClose: () => void;
  standalone?: boolean;
}

/**
 * Photo Studio = Crop & Resize for photo + signature (reference
 * resize_image style). PSC Photo is now its own separate tool at
 * /psc-photo — it no longer lives inside Photo Studio.
 */
export default function PhotoStudioTool({ onClose, standalone = false }: PhotoStudioToolProps) {
  return <CropResizeTool onClose={onClose} standalone={standalone} />;
}
