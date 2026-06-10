"""
gen_voice.py — Generación TTS directa con Gemini Native Audio
Para que Claude pueda generar voces sin UI (script standalone).

Uso:
  python gen_voice.py \
    --text "Hello world." \
    --voice Kore \
    --accent "American English warm B2B" \
    --style "Narrador profesional" \
    --output salida.mp3

Voces Gemini disponibles:
  Hombre: Fenrir, Charon, Puck, Orus, Achird
  Mujer:  Kore, Zephyr, Leda, Aoede, Sulafat

El acento es texto libre — Gemini lo interpreta del prompt instruccional.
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


def build_instruction(text: str, accent: str, style: str, speed: float = 1.0,
                       pitch: float = 0, emotion: float = 0.5) -> str:
    """Construye el prompt instruccional para Gemini Native Audio."""
    speed_desc = (
        "slowly and deliberately" if speed < 0.9
        else "with energetic faster pace" if speed > 1.1
        else "at natural pace"
    )
    pitch_desc = (
        "with a deep grave voice" if pitch < -1
        else "with a brighter higher voice" if pitch > 1
        else "with natural pitch"
    )
    emotion_desc = (
        "in a calm restrained tone" if emotion < 0.3
        else "with strong emotional energy" if emotion > 0.7
        else "with measured natural emotion"
    )
    return (
        f"Read the following text in {accent} accent, with a {style.lower()} delivery, "
        f"{speed_desc}, {pitch_desc}, {emotion_desc}. Text: {text}"
    )


def pcm_to_wav(pcm_bytes: bytes, output_path: Path,
               sample_rate: int = 24000, channels: int = 1, sample_width: int = 2):
    """Convierte PCM raw a WAV (Gemini devuelve PCM 24kHz 16-bit mono)."""
    with wave.open(str(output_path), "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(sample_width)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)


def generate(text: str, voice: str, accent: str, style: str,
             output: Path, speed: float = 1.0, pitch: float = 0, emotion: float = 0.5):
    """Genera audio TTS y lo guarda en `output` (WAV)."""
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY no encontrada (revisa .env de marb-voice)")

    client = genai.Client(api_key=api_key)

    prompt = build_instruction(text, accent, style, speed, pitch, emotion)

    response = client.models.generate_content(
        model="gemini-2.5-flash-preview-tts",
        contents=prompt,
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice)
                )
            ),
        ),
    )

    # Extraer datos PCM
    audio_data = None
    for cand in response.candidates or []:
        for part in cand.content.parts:
            if part.inline_data and part.inline_data.mime_type.startswith("audio/"):
                audio_data = part.inline_data.data
                break
        if audio_data:
            break

    if not audio_data:
        raise RuntimeError("Respuesta de Gemini sin audio")

    # PCM bytes
    if isinstance(audio_data, str):
        pcm_bytes = base64.b64decode(audio_data)
    else:
        pcm_bytes = audio_data

    output.parent.mkdir(parents=True, exist_ok=True)
    pcm_to_wav(pcm_bytes, output)
    return output


def main():
    parser = argparse.ArgumentParser(description="Gemini TTS directo")
    grp = parser.add_mutually_exclusive_group(required=True)
    grp.add_argument("--text", help="Texto a leer (inline)")
    grp.add_argument("--text-file", help="Ruta a archivo .txt con el texto (UTF-8) — usar cuando el texto es multilínea para evitar mangling de shell")
    parser.add_argument("--voice", default="Kore",
                        help="Voz Gemini (Kore, Zephyr, Aoede, Charon, Fenrir, etc.)")
    parser.add_argument("--accent", default="American English warm B2B",
                        help="Acento (texto libre, Gemini lo interpreta)")
    parser.add_argument("--style", default="Narrador profesional",
                        help="Estilo de delivery")
    parser.add_argument("--output", required=True, help="Ruta de salida (WAV)")
    parser.add_argument("--speed", type=float, default=1.0)
    parser.add_argument("--pitch", type=float, default=0)
    parser.add_argument("--emotion", type=float, default=0.5)

    args = parser.parse_args()
    load_env()

    text = args.text if args.text else Path(args.text_file).read_text(encoding="utf-8")

    out = generate(
        text=text,
        voice=args.voice,
        accent=args.accent,
        style=args.style,
        output=Path(args.output),
        speed=args.speed,
        pitch=args.pitch,
        emotion=args.emotion,
    )
    print(f"OK {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
