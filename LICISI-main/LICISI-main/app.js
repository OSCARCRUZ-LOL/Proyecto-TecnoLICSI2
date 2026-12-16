document.addEventListener("DOMContentLoaded", () => {
    const pdfViewer = document.getElementById("iframe-visor");
    const pdfPlaceholder = document.getElementById("pdf-placeholder");
    const docTitleAlert = document.getElementById("docTitle");
    const chatInput = document.querySelector(".chat-input");
    const chatHistory = document.querySelector(".chat-history");
    const btnSend = document.querySelector(".btn-send");
    const btnDescargarGrafica = document.getElementById("btnDescargarGrafica");
    const selectTipoGrafico = document.getElementById("tipoGrafico");
    const dialogoCarga = document.getElementById("dialogoCarga");
    const formularioCarga = document.getElementById("formularioCarga");
    const categoriaCarga = document.getElementById("categoriaCarga");
    const archivosCarga = document.getElementById("archivosCarga");
    const estadoCarga = document.getElementById("estadoCarga");
    const btnSubirArticulos = document.getElementById("btnSubirArticulos");

    let documentoActual = "";
    let chartInstance = null;
    let datosBackend = null;
    let buscadorInicializado = false;

    fetch("/api/datos")
        .then(response => response.json())
        .then(data => {
            actualizarInterfaz(data);
        })
        .catch(error => {
            console.error("Error cargando datos:", error);
            const menuContainer = document.getElementById("menuDinamico");
            if (menuContainer) {
                menuContainer.innerHTML = "<li style='color: #e30613; font-size: 12px; display: flex; align-items: center;'>No se pudo establecer conexión con el servidor local.</li>";
            }
        });

    function actualizarInterfaz(data) {
        datosBackend = data;
        document.getElementById("kpi-total").innerText = `${data.kpis.total_documentos}`;
        document.getElementById("kpi-dominante").innerText = data.kpis.linea_dominante;
        document.getElementById("kpi-promedio").innerText = `${data.kpis.promedio_area}`;

        renderizarGrafica(selectTipoGrafico.value);
        generarMenuDinamico(data.categorias);
        actualizarCategoriasCarga(data.categorias);

        if (!buscadorInicializado) {
            inicializarBuscador();
            buscadorInicializado = true;
        }

        const buscador = document.getElementById("buscador");
        if (buscador.value.trim()) {
            buscador.dispatchEvent(new Event("input"));
        }
    }

    function actualizarCategoriasCarga(categorias) {
        const categoriaSeleccionada = categoriaCarga.value;
        categoriaCarga.innerHTML = "";

        Object.keys(categorias).forEach(nombreCategoria => {
            const opcion = document.createElement("option");
            opcion.value = nombreCategoria;
            opcion.textContent = nombreCategoria;
            categoriaCarga.appendChild(opcion);
        });

        if (categorias[categoriaSeleccionada]) {
            categoriaCarga.value = categoriaSeleccionada;
        }
    }

    function abrirDialogoCarga(nombreCategoria) {
        estadoCarga.textContent = "";
        estadoCarga.classList.remove("error");
        categoriaCarga.value = nombreCategoria;
        dialogoCarga.showModal();
    }

    function cerrarDialogoCarga() {
        if (!btnSubirArticulos.disabled) {
            dialogoCarga.close();
        }
    }

    document.getElementById("btnCerrarCarga").addEventListener("click", cerrarDialogoCarga);
    document.getElementById("btnCancelarCarga").addEventListener("click", cerrarDialogoCarga);

    if (formularioCarga) {
        formularioCarga.addEventListener("submit", async evento => {
            evento.preventDefault();
            const archivos = Array.from(archivosCarga.files);
            if (archivos.length === 0) return;

            let subidos = 0;
            const limitePorArchivo = 1024 * 1024 * 1024;
            const archivoDemasiadoGrande = archivos.find(archivo => archivo.size > limitePorArchivo);
            if (archivoDemasiadoGrande) {
                estadoCarga.textContent = `${archivoDemasiadoGrande.name} supera el límite de 1 GB.`;
                estadoCarga.classList.add("error");
                return;
            }

            btnSubirArticulos.disabled = true;
            estadoCarga.classList.remove("error");

            try {
                for (const archivo of archivos) {
                    estadoCarga.textContent = `Subiendo ${archivo.name}...`;
                    const parametros = new URLSearchParams({
                        categoria: categoriaCarga.value,
                        nombre: archivo.name
                    });
                    const respuesta = await fetch(`/api/articulos?${parametros}`, {
                        method: "POST",
                        headers: { "Content-Type": "application/pdf" },
                        body: archivo
                    });
                    const resultado = await respuesta.json();

                    if (!respuesta.ok) {
                        throw new Error(resultado.detail || `No se pudo subir ${archivo.name}.`);
                    }
                    subidos += 1;
                }

                estadoCarga.textContent = `${subidos} artículo(s) agregado(s) correctamente.`;
                formularioCarga.reset();
            } catch (error) {
                estadoCarga.textContent = subidos > 0
                    ? `Se agregaron ${subidos} artículo(s). ${error.message}`
                    : error.message;
                estadoCarga.classList.add("error");
            } finally {
                btnSubirArticulos.disabled = false;
                if (subidos > 0) {
                    try {
                        const respuesta = await fetch("/api/datos");
                        if (!respuesta.ok) throw new Error("No se pudo actualizar el catálogo.");
                        actualizarInterfaz(await respuesta.json());
                    } catch (error) {
                        estadoCarga.textContent += ` ${error.message}`;
                        estadoCarga.classList.add("error");
                    }
                }
            }
        });
    }

    if (dialogoCarga) {
        dialogoCarga.addEventListener("click", evento => {
            if (evento.target === dialogoCarga) cerrarDialogoCarga();
        });
    }

    document.addEventListener("click", () => {
        document.querySelectorAll(".cat-tab-item").forEach(item => item.classList.remove("open"));
    });

    if (selectTipoGrafico) {
        selectTipoGrafico.addEventListener("change", (evento) => {
            renderizarGrafica(evento.target.value);
        });
    }

    function renderizarGrafica(tipoVisualizacion) {
        if (!datosBackend) return;

        const categorias = datosBackend.categorias;
        const ctx = document.getElementById('myChart').getContext('2d');
        const labels = Object.keys(categorias);
        const dataValues = labels.map(cat => categorias[cat].archivos.length);

        if (chartInstance) {
            chartInstance.destroy();
        }

        let chartType = 'bar';
        let indexAxis = 'x'; 

        if (tipoVisualizacion === 'bar-horizontal') {
            chartType = 'bar';
            indexAxis = 'y'; 
        } else if (tipoVisualizacion === 'pie') {
            chartType = 'pie';
        } else if (tipoVisualizacion === 'doughnut') {
            chartType = 'doughnut';
        }

        chartInstance = new Chart(ctx, {
            type: chartType,
            data: {
                labels: labels,
                datasets: [{
                    label: 'Artículos',
                    data: dataValues,
                    backgroundColor: [
                        '#182f63',
                        '#e30613',
                        '#2b4c8c',
                        '#64748b',
                        '#94a3b8'
                    ],
                    borderColor: '#ffffff',
                    borderWidth: (chartType === 'bar') ? 0 : 2,
                    borderRadius: (chartType === 'bar') ? 2 : 0
                }]
            },
            options: {
                indexAxis: (chartType === 'bar') ? indexAxis : 'x',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: (chartType === 'pie' || chartType === 'doughnut'),
                        position: 'bottom',
                        labels: {
                            color: '#374151',
                            boxWidth: 12,
                            padding: 10,
                            font: { size: 11, family: 'Inter' }
                        }
                    }
                },
                scales: (chartType === 'bar') ? {
                    x: {
                        ticks: { color: '#6b7280', stepSize: 2, font: { size: 11 } },
                        grid: { color: '#f3f4f6' }
                    },
                    y: {
                        ticks: { color: '#111827', font: { size: 11 } },
                        grid: { display: false }
                    }
                } : {} 
            }
        });
    }

    if (btnDescargarGrafica) {
        btnDescargarGrafica.addEventListener("click", () => {
            if (chartInstance) {
                const a = document.createElement('a');
                a.href = chartInstance.toBase64Image();
                a.download = 'distribucion_acervo_tuvch.png';
                a.click();
            }
        });
    }

    function generarMenuDinamico(categorias) {
        const menuContainer = document.getElementById("menuDinamico");
        if (!menuContainer) return; 
        
        menuContainer.innerHTML = ""; 
        const entradas = Object.entries(categorias);

        entradas.forEach(([nombreCat, datosCat], index) => {
            const li = document.createElement("li");
            li.className = "cat-tab-item";
            if (index >= Math.floor(entradas.length / 2) && entradas.length > 2) {
                li.classList.add("align-right");
            }

            const tabBtn = document.createElement("button");
            tabBtn.type = "button";
            tabBtn.className = "cat-tab-btn";
            tabBtn.innerHTML = `
                <span>${nombreCat}</span>
                <span class="cat-count" data-original-count="${datosCat.archivos.length}">${datosCat.archivos.length}</span>
                <i class="fas fa-chevron-down chevron-icon"></i>
            `;

            tabBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                const estabaAbierto = li.classList.contains("open");
                document.querySelectorAll(".cat-tab-item").forEach(item => item.classList.remove("open"));
                if (!estabaAbierto) li.classList.add("open");
            });

            const dropdown = document.createElement("div");
            dropdown.className = "cat-dropdown-panel";

            const headerInfo = document.createElement("div");
            headerInfo.className = "dropdown-header-info";
            headerInfo.innerHTML = `
                <h4>${nombreCat}</h4>
                <p>${datosCat.descripcion}</p>
            `;
            dropdown.appendChild(headerInfo);

            const docsList = document.createElement("div");
            docsList.className = "dropdown-docs-list";

            datosCat.archivos.forEach(archivo => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "btn-document";
                const nombreCorto = archivo.length > 52 ? archivo.substring(0, 52) + "..." : archivo;
                btn.innerHTML = `<i class="far fa-file-pdf" style="color: #e30613; flex-shrink: 0;"></i> <span>${nombreCorto}</span>`;
                btn.title = archivo;
                btn.setAttribute('data-full-name', archivo.toLowerCase());
                
                btn.addEventListener("click", (evento) => {
                    evento.stopPropagation();
                    document.querySelectorAll(".btn-document").forEach(b => b.classList.remove("active-doc"));
                    document.querySelectorAll(".cat-tab-item").forEach(item => item.classList.remove("has-active-doc", "open"));
                    
                    btn.classList.add("active-doc");
                    li.classList.add("has-active-doc", "open");

                    documentoActual = archivo;
                    docTitleAlert.innerText = archivo;
                    
                    pdfPlaceholder.style.display = 'none';
                    pdfViewer.style.display = 'block';
                    pdfViewer.src = `/pdfs/${archivo}`;
                    
                    chatHistory.innerHTML = `
                        <div class="chat-message bot">
                            <p><strong>Documento activo:</strong> ${archivo}.<br>Escribe tu consulta abajo para analizar este archivo.</p>
                        </div>`;
                });

                docsList.appendChild(btn);
            });

            dropdown.appendChild(docsList);

            const btnAgregarArticulo = document.createElement("button");
            btnAgregarArticulo.type = "button";
            btnAgregarArticulo.className = "btn-add-articles dropdown-add-article";
            btnAgregarArticulo.innerHTML = '<i class="fas fa-plus"></i><span>Agregar artículos a esta colección</span>';
            btnAgregarArticulo.addEventListener("click", evento => {
                evento.stopPropagation();
                abrirDialogoCarga(nombreCat);
            });
            dropdown.appendChild(btnAgregarArticulo);

            li.appendChild(tabBtn);
            li.appendChild(dropdown);
            menuContainer.appendChild(li);
        });
    }

    function enviarMensaje() {
        const mensaje = chatInput.value.trim();
        if (mensaje === "") return;
        if (documentoActual === "") return alert("Selecciona primero un artículo desde las pestañas superiores.");

        chatHistory.innerHTML += `<div class="chat-message user"><p>${mensaje}</p></div>`;
        chatInput.value = "";
        chatHistory.scrollTop = chatHistory.scrollHeight;

        fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ documento: documentoActual, mensaje: mensaje })
        })
        .then(response => response.json())
        .then(data => {
            const textoLimpio = data.respuesta.replace("🤖 IA:", "").replace(/\\/g, "");
            chatHistory.innerHTML += `<div class="chat-message bot"><p>${textoLimpio}</p></div>`;
            chatHistory.scrollTop = chatHistory.scrollHeight;
        })
        .catch(() => {
            chatHistory.innerHTML += `<div class="chat-message bot" style="border-left-color: #e30613;"><p>Error al procesar la consulta con el servidor.</p></div>`;
        });
    }

    if (btnSend && chatInput) {
        btnSend.addEventListener("click", enviarMensaje);
        chatInput.addEventListener("keypress", (e) => { if (e.key === "Enter") enviarMensaje(); });
    }

    function inicializarBuscador() {
        const inputBuscador = document.getElementById("buscador");
        if (!inputBuscador) return; 
        
        inputBuscador.addEventListener("input", (evento) => {
            const txt = evento.target.value.toLowerCase().trim();
            const documentos = document.querySelectorAll(".btn-document");
            const pestanas = document.querySelectorAll(".cat-tab-item");
            
            if (txt === "") {
                documentos.forEach(doc => doc.classList.remove("hidden"));
                pestanas.forEach(tab => {
                    tab.style.display = "flex";
                    tab.classList.remove("open");
                    const badge = tab.querySelector(".cat-count");
                    if (badge) badge.innerText = badge.getAttribute("data-original-count");
                });
                return;
            }

            documentos.forEach(doc => {
                if (doc.getAttribute('data-full-name').includes(txt)) {
                    doc.classList.remove("hidden");
                } else {
                    doc.classList.add("hidden");
                }
            });

            let primeraCoincidenciaAbierta = false;

            pestanas.forEach(tab => {
                const visibles = Array.from(tab.querySelectorAll('.btn-document')).filter(doc => !doc.classList.contains('hidden'));
                const badge = tab.querySelector(".cat-count");

                if (visibles.length > 0) {
                    tab.style.display = "flex";
                    if (badge) badge.innerText = visibles.length;
                    
                    if (!primeraCoincidenciaAbierta) {
                        tab.classList.add("open");
                        primeraCoincidenciaAbierta = true;
                    } else {
                        tab.classList.remove("open");
                    }
                } else {
                    tab.style.display = "none";
                    tab.classList.remove("open");
                }
            });
        });
    }
});