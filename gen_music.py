"""
gen_music.py — Generación de música con Lyria 3 (Gemini API)
Análogo a gen_voice.py — herramienta propia para evitar créditos Magnific.

⚠️ ESTADO 8 may 2026: NO USAR EN PRODUCCIÓN.
- lyria-3-clip-preview: produce solo ~4s y la salida suena a ruido (testeado, validado mal por Marco)
- lyria-3-pro-preview: requiere acceso preview especial (FinishReason.OTHER con nuestra API key)
Pivotar a Suno / Pixabay Music / ElevenLabs vía Magnific para música usable.
Re-evaluar este script cuando Lyria salga de preview con calidad estable.

Uso:
  python gen_music.py \
    --prompt "Modern minimalist tech corporate music, subtle piano + synth pads" \
    --output salida.wav

Modelos disponibles:
  lyria-3-clip-preview  (clips cortos, free preview)
  lyria-3-pro-preview   (full-length songs)

Coste: ~$0.08/canción (preview free durante beta).
"""

import argparse
import base64
import os
import sys
import wave
from pathlib import Path

try:
    from google import genai
    from google.genai import types
except ImportError:
    print("ERROR: instala con: pip install google-genai", file=sys.stderr)
    sys.exit(1)


def load_env():
    """Carga GEMINI_API_KEY desde .env del proyecto marb-voice."""
    env_path = Path(__file__).parent / ".env.local"
    if not env_path.exists():
        env_path = Path(__file__).parent / ".env"
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "=" in line:
                key, value = line.split("=", 1)
                value = value.strip().strip('"').strip("'")
                os.environ.setdefault(key.strip(), value)


def pcm_to_wav(pcm_bytes: bytes, output_path: Path,
               sample_rate: int = 44100, channels: int = 2, sample_width: int = 2):
    """Convierte PCM raw a WAV. Lyria 3 devuelve PCM 44.1kHz 16-bit estéreo."""
    with wave.open(str(output_path), "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(sample_width)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)


def generate(prompt: str, output: Path, model: str = "lyria-3-clip-preview",
             negative_prompt: str | None = None, seed: int | None = None):
    """Genera música con Lyria 3 y guarda en `output` (WAV)."""
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY no encontrada (revisa .env de marb-voice)")

    client = genai.Client(api_key=api_key)

    # Build request — Lyria 3 acepta prompt; negative_prompt se incluye en el prompt
    final_prompt = prompt
    if negative_prompt:
        final_prompt += f"\n\nAvoid: {negative_prompt}"

    response = client.models.generate_content(
        model=model,
        contents=final_prompt,
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
        ),
    )

    # Extract audio data
    audio_data = None
    mime_type = None
    for cand in response.candidates or []:
        if not cand.content or not cand.content.parts:
            # Diagnóstico de finish_reason
            finish = getattr(cand, "finish_reason", None)
            safety = getattr(cand, "safety_ratings", None)
            print(f"DEBUG candidato sin contenido. finish_reason={finish}, safety={safety}", file=sys.stderr)
            continue
        for part in cand.content.parts:
            if part.inline_data and part.inline_data.mime_type.startswith("audio/"):
                audio_data = part.inline_data.data
                mime_type = part.inline_data.mime_type
                break
        if audio_data:
            break

    if not audio_data:
        raise RuntimeError("Respuesta de Lyria sin audio (revisa stderr para finish_reason)")

    # PCM bytes
    if isinstance(audio_data, str):
        pcm_bytes = base64.b64decode(audio_data)
    else:
        pcm_bytes = audio_data

    output.parent.mkdir(parents=True, exist_ok=True)

    # Detectar formato del mime type
    if mime_type and "wav" in mime_type.lower():
        # Si es WAV ya empacado, escribir directamente
        output.write_bytes(pcm_bytes)
    else:
        # Asumir PCM raw — convertir a WAV
        pcm_to_wav(pcm_bytes, output)

    return output, mime_type


def main():
    parser = argparse.ArgumentParser(description="Lyria 3 música directo (Gemini API)")
    parser.add_argument("--prompt", required=True, help="Prompt descriptivo de la música")
    parser.add_argument("--output", required=True, help="Ruta de salida (WAV)")
    parser.add_argument("--model", default="lyria-3-clip-preview",
                        choices=["lyria-3-clip-preview", "lyria-3-pro-preview"])
    parser.add_argument("--negative", default=None, help="Negative prompt (qué evitar)")
    parser.add_argument("--seed", type=int, default=None)

    args = parser.parse_args()
    load_env()

    out, mime = generate(
        prompt=args.prompt,
        output=Path(args.output),
        model=args.model,
        negative_prompt=args.negative,
        seed=args.seed,
    )
    print(f"OK {out} ({out.stat().st_size} bytes, mime={mime})")


if __name__ == "__main__":
    main()
