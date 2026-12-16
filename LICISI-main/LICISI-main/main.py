import asyncio
import json
import re
import tempfile
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import os
import httpx

app = FastAPI(title="API Dashboard TUVCH", description="Backend para la gestión de literatura científica de TECNOLICSI.")

# --- INSTRUCCIONES DEL ASISTENTE (EDITA ESTO A TU GUSTO) ---
INSTRUCCIONES_IA = """
Eres el asistente académico de TECNOLICSI dentro de la API Dashboard TUVCH.
Responde en español, de forma clara, técnica y directa.
Toma en cuenta el archivo PDF seleccionado y la consulta del usuario sobre literatura
científica, entomología, agronomía, acuicultura, ganadería o inteligencia artificial.
Si no tienes el texto completo del PDF cargado en memoria, indícalo con transparencia
y orienta al usuario con base en el título/contexto del documento y tu conocimiento técnico.
"""

MODELO_OLLAMA = "llama3.2"
OLLAMA_URL = "http://localhost:11434/api/chat"

# --- MIDDLEWARE (CORS) ---
# Permite que tu frontend se comunique con este backend sin bloqueos de seguridad del navegador.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"], # Limitado a los métodos que realmente usamos
    allow_headers=["*"],
)

# --- MONTAR RUTAS ESTÁTICAS ---
DIRECTORIO_MAESTRO = str(Path(__file__).resolve().parent / "pdfs")
ARCHIVO_ARTICULOS_SUBIDOS = Path(__file__).resolve().parent / "articulos_subidos.json"
TAMANO_MAXIMO_PDF = 1024 ** 3
BLOQUEO_SUBIDAS = asyncio.Lock()

if os.path.exists(DIRECTORIO_MAESTRO):
    app.mount("/pdfs", StaticFiles(directory=DIRECTORIO_MAESTRO), name="pdfs")
else:
    print(f"⚠️ ADVERTENCIA: La carpeta '{DIRECTORIO_MAESTRO}' no existe en la raíz del proyecto.")

app.mount("/static", StaticFiles(directory="."), name="static")

# --- MODELOS DE DATOS ---
class MensajeChat(BaseModel):
    documento: str
    mensaje: str

def cargar_articulos_subidos():
    if not ARCHIVO_ARTICULOS_SUBIDOS.exists():
        return {}

    with ARCHIVO_ARTICULOS_SUBIDOS.open("r", encoding="utf-8") as archivo:
        articulos = json.load(archivo)

    if not isinstance(articulos, dict):
        raise HTTPException(status_code=500, detail="El catálogo de artículos subidos no es válido.")
    return articulos

# --- ENDPOINTS ---
@app.get("/")
def leer_index():
    if not os.path.exists("index.html"):
        raise HTTPException(status_code=404, detail="No se encontró el archivo index.html")
    return FileResponse("index.html")

@app.get("/api/datos")
def obtener_datos():
    detalles = {
        "Entomotecnología": {
            "descripcion": "Estudio, cría y monitoreo de insectos integrando visión artificial y aprendizaje profundo.",
            "archivos": [
                "1-s2.0-S0168169923000376-main.pdf", "1-s2.0-S0168169923008918-main.pdf", 
                "1-s2.0-S258972172500039X-main.pdf", "1-s2.0-S0952197623015427-main.pdf", 
                "1-s2.0-S2589721725000686-main.pdf", "2023-HeethoffvandeKamp-ArtificialIntelligenceinEntomology.pdf", 
                "c9183.pdf", "høye-et-al-2021-deep-learning-and-computer-vision-will-transform-entomology.pdf", 
                "jiff-article-p1895_3.pdf"
            ]
        },
        "Acuicultura": {
            "descripcion": "Sistemas de IA orientados a ecosistemas acuáticos, conteo de larvas y gestión inteligente de recursos marinos.",
            "archivos": [
                "1-s2.0-S277323712200020X-main.pdf", "1-s2.0-S2772375523001181-main.pdf", 
                "2077-9917-agro-13-01-79.pdf", "rsichejara,+8.+SA001-2022-Rev_Inteligencia+artificial+acuicultura_79-96.pdf"
            ]
        },
        "Agricultura": {
            "descripcion": "Adopción tecnológica en agronomía. Desde el análisis de cultivos, invernaderos y reconocimiento de enfermedades, hasta maquinaria autónoma.",
            "archivos": [
                "1-s2.0-S2589721721000350-main.pdf", "1-s2.0-S2589721725000790-main.pdf", 
                "1-s2.0-S2666154325001334-main.pdf", "1-s2.0-S2666154325001589-main.pdf", 
                "12331-Texto del artículo-61797-1-10-20240805.pdf", "63649052026.pdf", 
                "applsci-12-00906.pdf", "Articulo+Inteligencia+Artificial+ingenio8v2.pdf", 
                "Inteligencia_Artificial_y_Agricultura_nuevos_retos.pdf", "Inteligencia-artificial-en-el-sector-de-maquinaria-agricola-de-Argentina-diagnostico-de-madurez-y-recomendaciones-de-politica-para-acelerar-la-adopcion.pdf"
            ]
        },
        "Ganadería/Veterinaria": {
            "descripcion": "Monitoreo fisiológico y de bienestar animal utilizando cámaras térmicas e instrumentación IA para ganado y veterinaria.",
            "archivos": [
                "1-s2.0-S2589721725000716-main.pdf", "1-s2.0-S2772375525001224-main.pdf", 
                "Automatic broiler temperature measuring by thermal camera.pdf", "fvets-09-835529.pdf"
            ]
        },
        "IA General y Genéricos": {
            "descripcion": "Archivos fundamentales sobre algoritmos y revistas de ciencias aplicadas que proveen soporte metodológico transversal.",
            "archivos": [
                "LatIA_2024_116.pdf", "sensors-23-07045.pdf", "IJAISR180701.pdf"
            ]
        }
    }

    for categoria, archivos in cargar_articulos_subidos().items():
        if categoria in detalles and isinstance(archivos, list):
            detalles[categoria]["archivos"].extend(
                nombre for nombre in archivos
                if isinstance(nombre, str) and nombre not in detalles[categoria]["archivos"]
            )
    
    # Cálculo seguro de KPIs (Evita división por cero si 'detalles' está vacío)
    total_pdfs = sum(len(info["archivos"]) for info in detalles.values())
    promedio = total_pdfs / len(detalles) if len(detalles) > 0 else 0
    linea_dominante = max(detalles.keys(), key=lambda k: len(detalles[k]["archivos"])) if len(detalles) > 0 else "Ninguna"
    
    return {
        "kpis": {
            "total_documentos": total_pdfs,
            "promedio_area": round(promedio, 1),
            "linea_dominante": linea_dominante
        },
        "categorias": detalles
    }

@app.post("/api/articulos")
async def subir_articulo(categoria: str, nombre: str, request: Request):
    categorias = obtener_datos()["categorias"]
    if categoria not in categorias:
        raise HTTPException(status_code=400, detail="Selecciona una colección válida.")

    nombre_archivo = nombre.replace("\\", "/").rsplit("/", 1)[-1].strip()
    nombre_archivo = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", nombre_archivo).rstrip(" .")
    if not nombre_archivo.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Solo se permiten archivos PDF.")
    if not nombre_archivo or nombre_archivo in {".", ".."}:
        raise HTTPException(status_code=400, detail="El nombre del archivo no es válido.")
    if len(nombre_archivo) > 180:
        raise HTTPException(status_code=400, detail="El nombre del archivo es demasiado largo.")
    if nombre_archivo.split(".", 1)[0].upper() in {
        "CON", "PRN", "AUX", "NUL",
        *(f"COM{numero}" for numero in range(1, 10)),
        *(f"LPT{numero}" for numero in range(1, 10))
    }:
        nombre_archivo = f"_{nombre_archivo}"

    directorio_pdfs = Path(DIRECTORIO_MAESTRO)
    directorio_pdfs.mkdir(parents=True, exist_ok=True)
    longitud = request.headers.get("content-length")
    if longitud and longitud.isdigit() and int(longitud) > TAMANO_MAXIMO_PDF:
        raise HTTPException(status_code=413, detail="El archivo supera el límite de 1 GB.")

    archivo_temporal_subida = tempfile.NamedTemporaryFile(
        mode="wb",
        prefix=".articulo-",
        suffix=".tmp",
        dir=directorio_pdfs,
        delete=False
    )
    ruta_temporal_subida = Path(archivo_temporal_subida.name)
    tamano_subida = 0
    firma_pdf = bytearray()

    try:
        async for fragmento in request.stream():
            tamano_subida += len(fragmento)
            if tamano_subida > TAMANO_MAXIMO_PDF:
                raise HTTPException(status_code=413, detail="El archivo supera el límite de 1 GB.")
            if len(firma_pdf) < 5:
                firma_pdf.extend(fragmento[:5 - len(firma_pdf)])
            await asyncio.to_thread(archivo_temporal_subida.write, fragmento)

        await asyncio.to_thread(archivo_temporal_subida.close)
        if not firma_pdf.startswith(b"%PDF-"):
            raise HTTPException(status_code=400, detail="El archivo seleccionado no parece ser un PDF válido.")

        async with BLOQUEO_SUBIDAS:
            ruta_archivo = directorio_pdfs / nombre_archivo
            indice = 2
            while ruta_archivo.exists():
                ruta_archivo = directorio_pdfs / f"{Path(nombre_archivo).stem} ({indice}).pdf"
                indice += 1

            nombre_guardado = ruta_archivo.name
            articulos = cargar_articulos_subidos()
            articulos.setdefault(categoria, [])
            archivo_temporal = ARCHIVO_ARTICULOS_SUBIDOS.with_suffix(".tmp")

            try:
                os.replace(ruta_temporal_subida, ruta_archivo)
                articulos[categoria].append(nombre_guardado)
                with archivo_temporal.open("w", encoding="utf-8") as archivo:
                    json.dump(articulos, archivo, ensure_ascii=False, indent=2)
                os.replace(archivo_temporal, ARCHIVO_ARTICULOS_SUBIDOS)
            except OSError as error:
                if ruta_archivo.exists():
                    ruta_archivo.unlink()
                if archivo_temporal.exists():
                    archivo_temporal.unlink()
                raise HTTPException(status_code=500, detail=f"No se pudo guardar el artículo: {error}") from error
    finally:
        if not archivo_temporal_subida.closed:
            await asyncio.to_thread(archivo_temporal_subida.close)
        if ruta_temporal_subida.exists():
            ruta_temporal_subida.unlink()

    return {"mensaje": "Artículo agregado correctamente.", "nombre": nombre_guardado, "categoria": categoria}

@app.post("/api/chat")
async def procesar_chat(peticion: MensajeChat):
    try:
        # Validación de seguridad: Evita que el usuario mande un mensaje vacío al servidor
        if not peticion.mensaje or not peticion.documento:
            raise HTTPException(status_code=400, detail="El mensaje y el documento son obligatorios.")

        payload = {
            "model": MODELO_OLLAMA,
            "stream": False,
            "messages": [
                {"role": "system", "content": INSTRUCCIONES_IA.strip()},
                {
                    "role": "user",
                    "content": f"Documento activo: {peticion.documento}\nConsulta del usuario: {peticion.mensaje}"
                }
            ]
        }

        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(OLLAMA_URL, json=payload)
            response.raise_for_status()
            data = response.json()

        respuesta = data.get("message", {}).get("content", "No se recibió respuesta de Ollama.")
        return {"respuesta": respuesta}

    except HTTPException:
        raise
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"Error al conectar con Ollama: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error interno del servidor: {str(e)}")

# Para iniciar el servidor: uvicorn main:app --reload