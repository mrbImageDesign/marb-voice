"""
audio_sync.py — Análisis de sincronía música + voz off para spots publicitarios

Detecta beats musicales, transcribe voz off con timestamps por palabra,
identifica palabras clave del guion (marcadas con {keyword}) y reporta
dónde caen las palabras clave vs los beats musicales más cercanos.

Filosofía: NO modifica el audio. Solo reporta. El usuario decide en CapCut
si desplaza la voz al beat sugerido o deja como está.

Uso:
  python audio_sync.py \
    --music spot2_music.mp3 \
    --voice spot2_voiceover.wav \
    --script "Daily standups cost {five hours} every week. Loop turns those five hours into {ninety seconds} per person..." \
    --output timeline.json

Output:
  - timeline.json con beats música, transcripción voz, alineamientos por keyword
  - Reporte humano legible en stdout

Dependencias:
  pip install librosa soundfile google-genai
"""

import argparse
import json
import os
import re
import sys
from pathlib import Path

try:
    import librosa
except ImportError:
    sys.exit("Falta librosa. Instalar:\n  pip install librosa soundfile")

try:
    from google import genai
    from google.genai import types
except ImportError:
    sys.exit("Falta google-genai. Instalar:\n  pip install google-genai")


def load_env():
    """Carga GEMINI_API_KEY desde .env del proyecto marb-voice (mismo patrón que gen_voice.py)."""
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


# ============================================================
# 1) Detección de beats en la música
# ============================================================

def detect_beats(music_path: str) -> dict:
    """Detecta BPM y timestamps de beats usando librosa."""
    print(f"[1/4] Analizando música: {music_path}")
    y, sr = librosa.load(music_path)
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    beat_times = librosa.frames_to_time(beat_frames, sr=sr)
    duration = librosa.get_duration(y=y, sr=sr)

    # tempo puede llegar como array de 1 elem o escalar según versión
    bpm = float(tempo) if hasattr(tempo, "__len__") is False else float(tempo[0])

    return {
        "duration_seconds": round(float(duration), 3),
        "bpm": round(bpm, 1),
        "beats": [round(float(t), 3) for t in beat_times],
        "beat_count": len(beat_times),
    }


# ============================================================
# 2) Transcripción voz con timestamps (Gemini multimodal)
# ============================================================

def transcribe_voice(voice_path: str) -> list:
    """Transcribe voz off con timestamps usando Gemini 2.5 Pro multimodal."""
    print(f"[2/4] Transcribiendo voz: {voice_path}")

    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        sys.exit("Falta GEMINI_API_KEY o GOOGLE_API_KEY en entorno")

    client = genai.Client(api_key=api_key)

    with open(voice_path, "rb") as f:
        audio_bytes = f.read()

    suffix = Path(voice_path).suffix.lower()
    mime_map = {".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4"}
    mime = mime_map.get(suffix, "audio/wav")

    prompt = """Transcribe this audio with PRECISE word-level timestamps.

Return ONLY a valid JSON array with this exact format, no markdown, no code blocks:
[
  {"word": "Daily", "start": 0.0, "end": 0.34},
  {"word": "standups", "start": 0.34, "end": 0.92}
]

Rules:
- One entry per word (no punctuation as separate entry)
- Strip punctuation from words (write "team" not "team,")
- Timestamps in seconds with 3 decimals max
- Cover the entire audio
- Be precise — these timestamps will be used for video editing alignment"""

    response = client.models.generate_content(
        model="gemini-2.5-pro",
        contents=[
            types.Part.from_bytes(data=audio_bytes, mime_type=mime),
            prompt,
        ],
    )

    text = (response.text or "").strip()
    # Limpia posible code fence
    if text.startswith("```"):
        parts = text.split("```")
        if len(parts) >= 2:
            text = parts[1]
            if text.startswith("json"):
                text = text[4:]
            text = text.strip()

    try:
        words = json.loads(text)
    except json.JSONDecodeError:
        sys.exit(f"Gemini devolvió respuesta no parseable:\n{text[:500]}")

    return words


# ============================================================
# 3) Parser de palabras clave del guion
# ============================================================

def parse_keywords(script: str) -> list:
    """Extrae palabras clave marcadas con {keyword} del script.
    Deduplica manteniendo orden de aparición — si el script tiene {X} 2 veces,
    solo procesamos X una vez (find_all_keyword_occurrences encontrará las 2 ocurrencias)."""
    pattern = r"\{([^}]+)\}"
    raw = re.findall(pattern, script)
    seen = set()
    unique = []
    for k in raw:
        kk = k.strip()
        key = kk.lower()
        if key not in seen:
            seen.add(key)
            unique.append(kk)
    return unique


# Equivalencias número escrito ↔ dígitos (Gemini a veces transcribe uno u otro)
# Inglés + español
_NUMBER_WORDS = {
    # Inglés
    "zero": "0", "one": "1", "two": "2", "three": "3", "four": "4",
    "five": "5", "six": "6", "seven": "7", "eight": "8", "nine": "9",
    "ten": "10", "eleven": "11", "twelve": "12", "thirteen": "13",
    "fourteen": "14", "fifteen": "15", "sixteen": "16", "seventeen": "17",
    "eighteen": "18", "nineteen": "19", "twenty": "20", "thirty": "30",
    "forty": "40", "fifty": "50", "sixty": "60", "seventy": "70",
    "eighty": "80", "ninety": "90", "hundred": "100", "thousand": "1000",
    # Español
    "cero": "0", "uno": "1", "una": "1", "dos": "2", "tres": "3",
    "cuatro": "4", "cinco": "5", "seis": "6", "siete": "7", "ocho": "8",
    "nueve": "9", "diez": "10", "once": "11", "doce": "12", "trece": "13",
    "catorce": "14", "quince": "15", "dieciséis": "16", "dieciseis": "16",
    "diecisiete": "17", "dieciocho": "18", "diecinueve": "19", "veinte": "20",
    "veintiuno": "21", "veintidós": "22", "veintidos": "22", "treinta": "30",
    "cuarenta": "40", "cincuenta": "50", "sesenta": "60", "setenta": "70",
    "ochenta": "80", "noventa": "90", "cien": "100", "ciento": "100",
    "mil": "1000",
}


def _normalize(token: str) -> str:
    """Limpia y normaliza un token para matching: minúsculas, sin puntuación,
    convierte palabras-número a dígitos para que 'ninety'↔'90' coincidan."""
    token = re.sub(r"[^\w']", "", token.lower())
    return _NUMBER_WORDS.get(token, token)


def _levenshtein(a: str, b: str) -> int:
    """Distancia de Levenshtein simple para fuzzy matching de palabras."""
    if a == b:
        return 0
    if len(a) < len(b):
        a, b = b, a
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        curr = [i]
        for j, cb in enumerate(b, 1):
            ins = curr[j - 1] + 1
            dele = prev[j] + 1
            sub = prev[j - 1] + (ca != cb)
            curr.append(min(ins, dele, sub))
        prev = curr
    return prev[-1]


def _tokens_match(a: str, b: str, fuzzy_threshold: int = 2) -> bool:
    """¿Coinciden dos tokens? Match exacto o con Levenshtein ≤ threshold
    para palabras de longitud >= 5 (evita falsos positivos en palabras cortas)."""
    if a == b:
        return True
    if len(a) >= 5 and len(b) >= 5 and _levenshtein(a, b) <= fuzzy_threshold:
        return True
    return False


def find_all_keyword_occurrences(keyword: str, words: list) -> list:
    """Busca TODAS las ocurrencias de una palabra/frase clave en la transcripción.
    Tolerante a:
      - Equivalencias número-palabra ('ninety' ↔ '90', 'noventa' ↔ '90')
      - Fuzzy match Levenshtein ≤2 para palabras inventadas/extranjeras
        (ej. 'Brackenmoor' ↔ 'Brackenmore' que Gemini transcribe fonéticamente)

    Devuelve lista de matches (vacía si no hay ninguno).
    """
    keyword_tokens = [_normalize(w) for w in keyword.split()]
    transcript_tokens = [_normalize(w["word"]) for w in words]
    n = len(keyword_tokens)
    matches = []
    for i in range(len(transcript_tokens) - n + 1):
        # Match si TODOS los tokens coinciden (exacto o fuzzy)
        ok = all(
            _tokens_match(transcript_tokens[i + j], keyword_tokens[j])
            for j in range(n)
        )
        if ok:
            start = words[i]["start"]
            end = words[i + n - 1]["end"]
            matches.append({
                "matched_text": " ".join(w["word"] for w in words[i:i + n]),
                "start": round(float(start), 3),
                "end": round(float(end), 3),
                "mid": round(float((start + end) / 2), 3),
            })
    return matches


def find_keyword_in_transcript(keyword: str, words: list) -> dict | None:
    """Compatibilidad — devuelve solo la primera ocurrencia.
    Para nuevos usos, preferir find_all_keyword_occurrences."""
    matches = find_all_keyword_occurrences(keyword, words)
    return matches[0] if matches else None


# ============================================================
# 4) Búsqueda de beat más cercano
# ============================================================

def find_nearest_beat(target_time: float, beats: list, max_distance: float = 2.0) -> dict | None:
    """Encuentra el beat más cercano a un tiempo dado, dentro de max_distance."""
    best_beat = None
    best_offset = float("inf")
    for beat in beats:
        offset = beat - target_time
        if abs(offset) < abs(best_offset) and abs(offset) <= max_distance:
            best_offset = offset
            best_beat = beat
    if best_beat is None:
        return None
    return {
        "beat_time": round(float(best_beat), 3),
        "offset_seconds": round(float(best_offset), 3),
        "offset_ms": int(round(best_offset * 1000)),
    }


def find_nearest_beat_anywhere(target_time: float, beats: list) -> dict | None:
    """Versión sin límite de distancia — útil para diagnóstico cuando no hay
    beat 'cercano' pero queremos saber dónde está el más próximo de toda la canción."""
    if not beats:
        return None
    best_beat = min(beats, key=lambda b: abs(b - target_time))
    offset = best_beat - target_time
    return {
        "beat_time": round(float(best_beat), 3),
        "offset_seconds": round(float(offset), 3),
        "offset_ms": int(round(offset * 1000)),
    }


# ============================================================
# 5) Construcción del reporte de alineamiento
# ============================================================

def _analyze_match(kw, match, beats, tolerance_ms, occurrence_idx=None, total_occurrences=None):
    """Analiza UN match de keyword vs beats. Devuelve dict con status + recomendación."""
    nearest = find_nearest_beat(match["mid"], beats)
    base = {
        "keyword": kw,
        "matched_text": match["matched_text"],
        "voice_start": match["start"],
        "voice_end": match["end"],
        "voice_mid": match["mid"],
    }
    if occurrence_idx is not None:
        base["occurrence"] = f"{occurrence_idx}/{total_occurrences}"

    if nearest is None:
        absolute_nearest = find_nearest_beat_anywhere(match["mid"], beats)
        base.update({
            "status": "NO_NEARBY_BEAT",
            "absolute_nearest_beat": absolute_nearest,
            "message": (
                f"No hay beat dentro de ±2s. "
                f"Beat más próximo de toda la canción: {absolute_nearest['beat_time']}s "
                f"({absolute_nearest['offset_ms']:+d}ms). "
                "Probable: la música no tiene percusión marcada en esta zona."
            ) if absolute_nearest else "No hay beats detectados en la canción",
        })
        return base

    within_tol = abs(nearest["offset_ms"]) <= tolerance_ms
    # FIX bug v1: shift_recommendation_ms = offset (no -offset).
    # Si offset positivo (beat después de voz): retrasar voz +offset_ms (mover derecha en CapCut).
    # Si offset negativo (beat antes de voz):   avanzar voz +offset_ms (mover izquierda en CapCut).
    shift = 0 if within_tol else nearest["offset_ms"]
    direction = (
        "" if within_tol
        else " (retrasar / mover DERECHA en timeline)" if shift > 0
        else " (avanzar / mover IZQUIERDA en timeline)"
    )

    base.update({
        "nearest_beat": nearest["beat_time"],
        "offset_ms": nearest["offset_ms"],
        "status": "ALIGNED" if within_tol else "NEEDS_SHIFT",
        "shift_recommendation_ms": shift,
        "message": (
            f"Cae en beat (offset {nearest['offset_ms']:+d}ms, dentro tolerancia)"
            if within_tol
            else f"Mover voz {shift:+d}ms{direction}"
        ),
    })
    return base


def build_alignment_report(beats_info, voice_words, keywords, tolerance_ms=100):
    """Construye el reporte completo. Maneja keywords con múltiples ocurrencias."""
    print("[3/4] Buscando alineamientos...")
    aligned = []
    for kw in keywords:
        matches = find_all_keyword_occurrences(kw, voice_words)
        if not matches:
            aligned.append({
                "keyword": kw,
                "status": "NOT_FOUND",
                "message": f"'{kw}' no encontrada en transcripción",
            })
            continue

        # Si solo hay 1 match, no anotamos occurrence_idx
        if len(matches) == 1:
            aligned.append(_analyze_match(kw, matches[0], beats_info["beats"], tolerance_ms))
        else:
            # Múltiples ocurrencias: una entrada por cada una
            for i, m in enumerate(matches, 1):
                aligned.append(_analyze_match(
                    kw, m, beats_info["beats"], tolerance_ms,
                    occurrence_idx=i, total_occurrences=len(matches),
                ))

    # Análisis global: ¿la música tiene beats en la zona donde cae la voz?
    voice_duration = float(voice_words[-1]["end"]) if voice_words else 0
    beats_in_voice_zone = [b for b in beats_info["beats"] if b <= voice_duration + 1]
    music_quality_warning = None
    if voice_duration > 0 and len(beats_in_voice_zone) < (voice_duration * 0.3):
        # Menos de 0.3 beats por segundo = música atmospheric, mala para sync rítmico
        music_quality_warning = (
            f"La música tiene solo {len(beats_in_voice_zone)} beats en los primeros "
            f"{voice_duration:.1f}s del spot. "
            "Probable que sea intro atmospheric sin percusión clara. "
            "Para sync rítmico, considera: (1) usar otra parte de la canción donde "
            "haya beats marcados, o (2) cambiar a música con percusión desde el inicio."
        )

    return {
        "music": {
            **beats_info,
            "beats_in_voice_zone": len(beats_in_voice_zone),
            "music_quality_warning": music_quality_warning,
        },
        "voice": {
            "words_count": len(voice_words),
            "duration_seconds": (
                round(float(voice_words[-1]["end"]), 3) if voice_words else 0
            ),
            "transcription": voice_words,
        },
        "keywords": keywords,
        "alignments": aligned,
        "tolerance_ms": tolerance_ms,
    }


def print_human_report(report):
    """Versión humana del reporte para stdout."""
    print("\n" + "=" * 60)
    print("REPORTE DE ALINEACIÓN MÚSICA + VOZ")
    print("=" * 60)
    m = report["music"]
    v = report["voice"]
    print("\nMÚSICA")
    print(f"  Duración: {m['duration_seconds']}s")
    print(f"  BPM:      {m['bpm']}")
    print(f"  Beats totales: {m['beat_count']}")
    print(f"  Beats en zona del spot ({v['duration_seconds']}s): {m['beats_in_voice_zone']}")
    if m.get("music_quality_warning"):
        print(f"\n  AVISO MÚSICA: {m['music_quality_warning']}")
    print("\nVOZ")
    print(f"  Palabras transcritas: {v['words_count']}")
    print(f"  Duración voz:         {v['duration_seconds']}s")
    print(f"\nPALABRAS CLAVE (tolerancia ±{report['tolerance_ms']}ms)")
    for a in report["alignments"]:
        kw = a["keyword"]
        status = a["status"]
        occ = f" [{a['occurrence']}]" if "occurrence" in a else ""
        if status == "NOT_FOUND":
            print(f"  X '{kw}' — NO ENCONTRADA en transcripción")
        elif status == "NO_NEARBY_BEAT":
            far = a.get("absolute_nearest_beat")
            if far:
                print(f"  ! '{kw}'{occ} (voz en {a['voice_mid']}s) — sin beat en ±2s")
                print(f"      Beat más próximo: {far['beat_time']}s ({far['offset_ms']:+d}ms)")
                print(f"      Probable causa: música sin percusión en esta zona del spot")
            else:
                print(f"  ! '{kw}'{occ} (en {a['voice_mid']}s) — sin beat detectado")
        elif status == "ALIGNED":
            print(f"  + '{kw}'{occ} — voz {a['voice_mid']}s · beat {a['nearest_beat']}s · {a['offset_ms']:+d}ms (dentro)")
        else:  # NEEDS_SHIFT
            shift = a['shift_recommendation_ms']
            direction = "-> mover DERECHA (retrasar)" if shift > 0 else "<- mover IZQUIERDA (avanzar)"
            print(f"  ~ '{kw}'{occ} — voz {a['voice_mid']}s · beat {a['nearest_beat']}s · offset {a['offset_ms']:+d}ms")
            print(f"      => Shift voz {shift:+d}ms  {direction}")

    # Análisis global: ¿hay shift consistente que clave la mayoría?
    needs_shift = [a for a in report["alignments"] if a.get("status") == "NEEDS_SHIFT"]
    if len(needs_shift) >= 2:
        shifts = [a["shift_recommendation_ms"] for a in needs_shift]
        avg_shift = sum(shifts) // len(shifts)
        same_direction = all(s > 0 for s in shifts) or all(s < 0 for s in shifts)
        print()
        if same_direction:
            print(f"  GLOBAL: las {len(needs_shift)} palabras NEEDS_SHIFT van todas en misma dirección.")
            print(f"           Shift global sugerido: {avg_shift:+d}ms (promedio)")
            print(f"           Aplicar a TODA la voz off → varias palabras se clavarán juntas")
        else:
            print(f"  GLOBAL: las {len(needs_shift)} palabras NEEDS_SHIFT van en direcciones OPUESTAS.")
            print(f"           No hay shift global óptimo. Ajusta cada palabra por separado en CapCut")
            print(f"           o itera el guion para que el ritmo de la voz cuadre mejor.")
    print()


# ============================================================
# Main
# ============================================================

def main():
    parser = argparse.ArgumentParser(
        description="Análisis de sincronía música+voz para spots"
    )
    parser.add_argument("--music", required=True, help="Música (mp3/wav)")
    parser.add_argument("--voice", required=True, help="Voz off (wav/mp3)")
    parser.add_argument("--script", help="Guion con palabras clave entre {}")
    parser.add_argument("--script-file", help="Archivo con guion")
    parser.add_argument("--output", default="timeline.json", help="JSON salida")
    parser.add_argument("--tolerance", type=int, default=100, help="ms (def 100)")
    args = parser.parse_args()

    load_env()

    if not args.script and not args.script_file:
        sys.exit("Necesitas --script o --script-file")

    if args.script_file:
        script = Path(args.script_file).read_text(encoding="utf-8")
    else:
        script = args.script

    keywords = parse_keywords(script)
    if not keywords:
        sys.exit("No se encontraron {palabras clave} en el guion")

    print(f"Palabras clave detectadas: {keywords}")

    beats_info = detect_beats(args.music)
    voice_words = transcribe_voice(args.voice)
    report = build_alignment_report(beats_info, voice_words, keywords, args.tolerance)

    print_human_report(report)

    print(f"[4/4] Guardando reporte: {args.output}")
    Path(args.output).write_text(
        json.dumps(report, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print("Listo.\n")


if __name__ == "__main__":
    main()
