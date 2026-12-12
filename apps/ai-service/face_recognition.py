"""
Face Recognition module for Oakit attendance.
Uses insightface (ArcFace buffalo_sc model — CPU-friendly, no GPU required).
Provides:
  - extract_embedding(image_bytes) → 512-dim numpy array
  - recognize_faces(image_bytes, known_embeddings) → list of matches
"""

import numpy as np
import io
import cv2
from typing import Optional

_app = None  # lazy-loaded insightface app

def _get_app():
    global _app
    if _app is None:
        import insightface
        from insightface.app import FaceAnalysis
        # buffalo_sc is the smallest/fastest CPU model
        _app = FaceAnalysis(name="buffalo_sc", providers=["CPUExecutionProvider"])
        _app.prepare(ctx_id=-1, det_size=(640, 640))
    return _app


def _decode_image(image_bytes: bytes) -> np.ndarray:
    arr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not decode image")
    return img


def extract_embedding(image_bytes: bytes) -> Optional[list]:
    """
    Extract a 512-dim face embedding from a single-face photo (enrollment).
    Returns the embedding as a plain Python list, or None if no face found.
    """
    try:
        app = _get_app()
        img = _decode_image(image_bytes)
        faces = app.get(img)
        if not faces:
            return None
        # Pick the largest face (most prominent)
        face = max(faces, key=lambda f: (f.bbox[2]-f.bbox[0]) * (f.bbox[3]-f.bbox[1]))
        return face.embedding.tolist()
    except Exception as e:
        print(f"[face_recognition] extract_embedding error: {e}")
        return None


def recognize_faces(
    image_bytes: bytes,
    known_embeddings: list[dict],  # [{"student_id": ..., "embedding": [...]}, ...]
    threshold: float = 0.45,
) -> list[dict]:
    """
    Detect all faces in a classroom photo and match against known embeddings.
    
    Args:
        image_bytes: JPEG/PNG photo bytes
        known_embeddings: list of {"student_id": str, "embedding": list[float]}
        threshold: cosine distance threshold (lower = stricter). 0.45 works well for ArcFace.
    
    Returns:
        list of {"student_id": str, "confidence": float, "bbox": [x1,y1,x2,y2]}
        One entry per detected face that matched a known student.
    """
    try:
        app = _get_app()
        img = _decode_image(image_bytes)
        faces = app.get(img)
        if not faces:
            return []

        if not known_embeddings:
            return []

        # Pre-compute known embedding matrix for fast cosine similarity
        ids = [e["student_id"] for e in known_embeddings]
        known_matrix = np.array([e["embedding"] for e in known_embeddings], dtype=np.float32)
        # Normalize rows
        norms = np.linalg.norm(known_matrix, axis=1, keepdims=True)
        norms[norms == 0] = 1
        known_norm = known_matrix / norms

        results = []
        for face in faces:
            emb = face.embedding.astype(np.float32)
            emb = emb / (np.linalg.norm(emb) or 1)

            # Cosine similarity = dot product of normalized vectors
            sims = known_norm @ emb
            best_idx = int(np.argmax(sims))
            best_sim = float(sims[best_idx])

            # Convert cosine similarity to distance: dist = 1 - sim
            # ArcFace threshold: dist < 0.45 → same person
            dist = 1.0 - best_sim
            if dist < threshold:
                bbox = [int(x) for x in face.bbox.tolist()]
                results.append({
                    "student_id": ids[best_idx],
                    "confidence": round(best_sim * 100, 1),  # % confidence
                    "distance": round(dist, 4),
                    "bbox": bbox,
                })

        return results

    except Exception as e:
        print(f"[face_recognition] recognize_faces error: {e}")
        return []
