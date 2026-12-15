// Pantallas de lector (catalogo, mis prestamos) y auditor (reportes).
// Escucha el evento 'vista-cargada' de index.html y usa window.apiFetch.
(() => {
  const REPORTES = [
    ['top-libros', 'Libros más prestados'],
    ['lectores-que-mas-leen', 'Lectores que más leen'],
    ['morosos', 'Morosos'],
    ['avisos-mora', 'Avisos de mora'],
  ];

  const TITULOS = {
    isbn: 'ISBN', titulo: 'Título', autor: 'Autor', categoria: 'Categoría',
    ejemplares_disponibles: 'Disponibles', id_prestamo: 'Préstamo',
    fecha_prestamo: 'Prestado', fecha_vencimiento: 'Vence',
    fecha_devolucion: 'Devuelto', en_mora: 'En mora', documento: 'Documento',
    nombre: 'Nombre', total_prestamos: 'Préstamos', libros_leidos: 'Libros leídos',
    prestamos_en_mora: 'En mora', dias_mora_maximo: 'Días de mora (máx.)',
    correo: 'Correo', telefono: 'Teléfono', dias_mora: 'Días de mora',
  };

  // Todo se escribe con textContent: un dato de la base nunca se interpreta como HTML.
  function elemento(etiqueta, texto) {
    const e = document.createElement(etiqueta);
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  function tabla(filas) {
    if (filas.length === 0) return elemento('p', 'No hay resultados.');
    const t = elemento('table');
    t.style.cssText = 'width:100%;border-collapse:collapse;font-size:0.9rem';
    const columnas = Object.keys(filas[0]);
    const cabecera = t.createTHead().insertRow();
    for (const c of columnas) cabecera.appendChild(elemento('th', TITULOS[c] ?? c));
    const cuerpo = t.createTBody();
    for (const fila of filas) {
      const tr = cuerpo.insertRow();
      for (const c of columnas) {
        const v = fila[c];
        tr.insertCell().textContent =
          typeof v === 'boolean' ? (v ? 'Sí' : 'No') : (v ?? '—');
      }
    }
    for (const celda of t.querySelectorAll('th, td')) {
      celda.style.cssText = 'text-align:left;padding:0.4rem;border-bottom:1px solid var(--borde)';
    }
    const caja = elemento('div');
    caja.style.overflowX = 'auto';
    caja.appendChild(t);
    return caja;
  }

  async function mostrar(destino, url) {
    // Si el usuario pide otra cosa antes de que llegue esta respuesta, se ignora.
    destino.dataset.pedido = url;
    destino.replaceChildren(elemento('p', 'Cargando…'));
    let contenido;
    try {
      const res = await window.apiFetch(url);
      const datos = await res.json();
      contenido = res.ok ? tabla(datos) : elemento('p', datos.error ?? 'Error al consultar');
    } catch {
      contenido = elemento('p', 'No se pudo conectar con el servidor');
    }
    if (destino.dataset.pedido === url) destino.replaceChildren(contenido);
  }

  function catalogo(vista) {
    const formulario = elemento('form');
    formulario.style.cssText = 'display:flex;gap:0.5rem;margin-bottom:1rem';
    const busqueda = elemento('input');
    busqueda.placeholder = 'Buscar por título o autor';
    busqueda.setAttribute('aria-label', 'Buscar por título o autor');
    formulario.append(busqueda, elemento('button', 'Buscar'));
    const resultado = elemento('div');
    formulario.addEventListener('submit', (e) => {
      e.preventDefault();
      mostrar(resultado, `/libros?q=${encodeURIComponent(busqueda.value.trim())}`);
    });
    vista.append(formulario, resultado);
    mostrar(resultado, '/libros');
  }

  function reportes(vista) {
    const botones = elemento('div');
    botones.style.cssText = 'display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:1rem';
    const resultado = elemento('div');
    for (const [ruta, titulo] of REPORTES) {
      const boton = elemento('button', titulo);
      boton.addEventListener('click', () => mostrar(resultado, `/reportes/${ruta}`));
      botones.appendChild(boton);
    }
    vista.append(botones, resultado);
    mostrar(resultado, `/reportes/${REPORTES[0][0]}`);
  }

  window.addEventListener('vista-cargada', ({ detail }) => {
    const vista = document.getElementById(`vista-${detail.id}`);
    if (detail.id === 'catalogo') catalogo(vista);
    if (detail.id === 'mis-prestamos') mostrar(vista, '/lectores/mis-prestamos');
    if (detail.id === 'reportes') reportes(vista);
  });
})();
