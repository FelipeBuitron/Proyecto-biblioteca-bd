// Pantallas de bibliotecario (libros, lectores, préstamos) y administrador (cuentas).
// Escucha el evento 'vista-cargada' de index.html y usa window.apiFetch.
//
// Aquí no se repiten las reglas de negocio: si algo no se puede (lector en mora,
// ejemplar ya prestado...), la base lo rechaza y se muestra su mensaje.
(() => {
  const estilos = document.createElement('style');
  estilos.textContent = `
    .ba-form { display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));
               gap:0.75rem; align-items:end; margin-bottom:0.75rem; }
    .ba-form .campo { margin:0; }
    .ba-barra { display:flex; gap:0.5rem; flex-wrap:wrap; margin:1.25rem 0 0.75rem; }
    .ba-barra input { flex:1; min-width:180px; width:auto; }
    .ba-tabla { overflow-x:auto; }
    .ba-tabla table { width:100%; border-collapse:collapse; font-size:0.9rem; }
    .ba-tabla th, .ba-tabla td { text-align:left; padding:0.45rem; border-bottom:1px solid var(--borde); }
    .ba-tabla .ba-junto { white-space:nowrap; }
    .ba-tabla button { padding:0.3rem 0.6rem; font-size:0.8rem; margin:0.1rem 0.25rem 0.1rem 0; }
    .ba-aviso { min-height:1.3rem; margin:0 0 0.5rem; font-size:0.9rem; color:#166534; }
    .ba-aviso.mal, .ba-mora { color:var(--error); }
    .ba-mora { font-weight:600; }
    .ba-titulo { margin:0 0 0.75rem; font-size:1rem; }`;
  document.head.appendChild(estilos);

  // ===== Piezas comunes =====

  // Todo texto entra como nodo de texto: un dato de la base nunca se interpreta como HTML.
  function el(etiqueta, atributos = {}, ...hijos) {
    const e = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(atributos)) {
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else if (v !== false && v != null) e.setAttribute(k, v);
    }
    e.append(...hijos);
    return e;
  }

  const NOMBRE_CAMPO = {
    isbn: 'el ISBN', documento: 'el documento', correo: 'el correo',
    nombre_usuario: 'el usuario', id_ejemplar: 'el código de la copia',
  };

  // Llama a la API. Devuelve los datos, o lanza un Error con un mensaje para mostrar.
  async function pedir(url, metodo = 'GET', cuerpo) {
    let res;
    try {
      res = await window.apiFetch(url, { method: metodo, body: cuerpo && JSON.stringify(cuerpo) });
    } catch {
      throw new Error('No se pudo conectar con el servidor');
    }
    const datos = res.status === 204 ? null : await res.json();
    if (res.ok) return datos;
    // Un 409 trae el campo repetido en el detalle: Key (correo)=(x) already exists.
    const repetido = /\((\w+)\)=\(/.exec(datos.detalle ?? '');
    if (res.status === 409 && NOMBRE_CAMPO[repetido?.[1]]) {
      throw new Error(`Ya existe un registro con ${NOMBRE_CAMPO[repetido[1]]} que escribiste`);
    }
    throw new Error(datos.error ?? 'Error al hacer la operación');
  }

  function crearAviso() {
    const p = el('p', { class: 'ba-aviso', role: 'status' });
    return {
      nodo: p,
      bien(texto) { p.className = 'ba-aviso'; p.textContent = texto; },
      mal(texto) { p.className = 'ba-aviso mal'; p.textContent = texto; },
    };
  }

  // campos: [{ nombre, etiqueta, ...atributos del input }]
  function crearFormulario(campos, textoBoton, alEnviar) {
    const form = el('form', { class: 'ba-form' });
    for (const { nombre, etiqueta, ...atributos } of campos) {
      const id = `ba-${nombre}`;
      form.append(el('div', { class: 'campo' },
        el('label', { for: id }, etiqueta),
        el('input', { id, name: nombre, autocomplete: 'off', ...atributos })));
    }
    const boton = el('button', { type: 'submit' }, textoBoton);
    form.append(boton);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      // Los campos vacíos no se envían: para la API es "sin dato".
      const datos = {};
      for (const [k, v] of new FormData(form)) {
        if (v.trim() !== '') datos[k] = k === 'contrasena' ? v : v.trim();
      }
      boton.disabled = true;
      try { await alEnviar(datos, form); } finally { boton.disabled = false; }
    });
    return form;
  }

  // El primer clic pregunta y el segundo ejecuta: evita bajas y devoluciones por error.
  function botonConfirmar(texto, accion) {
    const boton = el('button', { type: 'button', class: 'secundario' }, texto);
    let espera;
    boton.addEventListener('click', async () => {
      if (!espera) {
        boton.textContent = '¿Confirmar?';
        espera = setTimeout(() => { espera = null; boton.textContent = texto; }, 4000);
        return;
      }
      clearTimeout(espera);
      boton.disabled = true;
      await accion();
      espera = null;
      boton.disabled = false;
      boton.textContent = texto;
    });
    return boton;
  }

  // columnas: [[título, fila => texto o nodo, clase de la celda (opcional)]]
  function crearTabla(filas, columnas) {
    if (filas.length === 0) return el('p', {}, 'No hay resultados.');
    const cabecera = el('tr', {}, ...columnas.map(([titulo]) => el('th', { scope: 'col' }, titulo)));
    const cuerpo = filas.map((fila) =>
      el('tr', {}, ...columnas.map(([, valor, clase]) => el('td', { class: clase }, valor(fila) ?? '—'))));
    return el('div', { class: 'ba-tabla' },
      el('table', {}, el('thead', {}, cabecera), el('tbody', {}, ...cuerpo)));
  }

  const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;

  function grupo(...nodos) {
    const f = document.createDocumentFragment();
    f.append(...nodos);
    return f;
  }

  // Lista con buscador. Devuelve { nodo, recargar }.
  function crearLista(ruta, textoBusqueda, columnas) {
    const busqueda = el('input', { placeholder: textoBusqueda, 'aria-label': textoBusqueda });
    const resultado = el('div');
    let turno = 0;
    async function recargar() {
      const mio = ++turno;   // si se busca otra cosa antes de que responda, esta se ignora
      let contenido;
      try {
        const filas = await pedir(`${ruta}?q=${encodeURIComponent(busqueda.value.trim())}`);
        contenido = crearTabla(filas, columnas);
      } catch (err) {
        contenido = el('p', { class: 'error-msg' }, err.message);
      }
      if (mio === turno) resultado.replaceChildren(contenido);
    }
    const barra = el('form', {
      class: 'ba-barra',
      onsubmit: (e) => { e.preventDefault(); recargar(); },
    }, busqueda, el('button', {}, 'Buscar'));
    recargar();
    return { nodo: grupo(barra, resultado), recargar };
  }

  // ===== Bibliotecario: préstamos y devoluciones =====
  function prestamos(vista) {
    const aviso = crearAviso();
    const copias = el('datalist', { id: 'ba-copias' });
    const resultado = el('div');
    let soloAbiertos = true;

    const form = crearFormulario([
      { nombre: 'documento', etiqueta: 'Documento del lector', required: true, inputmode: 'numeric' },
      { nombre: 'id_ejemplar', etiqueta: 'Código de la copia', required: true, list: 'ba-copias',
        placeholder: 'Escribe el título o el código' },
    ], 'Registrar préstamo', async (datos, f) => {
      try {
        const p = await pedir('/prestamos', 'POST', datos);
        aviso.bien(`Prestado: "${p.titulo}" a ${p.lector}. Vence el ${p.fecha_vencimiento}.`);
        f.reset();
        await recargar();
      } catch (err) {
        aviso.mal(err.message);
      }
    });

    async function devolver(id) {
      try {
        const p = await pedir(`/prestamos/${id}/devolucion`, 'POST');
        aviso.bien(`Devuelto: "${p.titulo}", de ${p.lector}.` +
          (p.dias_mora > 0 ? ` Tenía ${dias(p.dias_mora)} de mora.` : ''));
        await recargar();
      } catch (err) {
        aviso.mal(err.message);
      }
    }

    const columnas = [
      ['N.º', (p) => p.id_prestamo],
      ['Libro', (p) => p.titulo],
      ['Copia', (p) => p.id_ejemplar, 'ba-junto'],
      ['Lector', (p) => `${p.lector} (${p.documento})`],
      ['Prestado', (p) => p.fecha_prestamo, 'ba-junto'],
      ['Vence', (p) => p.fecha_vencimiento, 'ba-junto'],
      ['Mora', (p) => (p.dias_mora > 0
        ? el('span', { class: 'ba-mora' }, dias(p.dias_mora)) : 'No'), 'ba-junto'],
      ['Devolución', (p) => p.fecha_devolucion
        ?? botonConfirmar('Devolver', () => devolver(p.id_prestamo)), 'ba-junto'],
    ];

    async function recargar() {
      try {
        const [filas, disponibles] = await Promise.all([
          pedir(`/prestamos?abiertos=${soloAbiertos}`),
          pedir('/ejemplares/disponibles'),
        ]);
        resultado.replaceChildren(crearTabla(filas, columnas));
        copias.replaceChildren(...disponibles.map((c) =>
          el('option', { value: c.id_ejemplar }, c.titulo)));
      } catch (err) {
        resultado.replaceChildren(el('p', { class: 'error-msg' }, err.message));
      }
    }

    const filtro = el('button', { type: 'button', class: 'secundario', onclick: () => {
      soloAbiertos = !soloAbiertos;
      filtro.textContent = soloAbiertos ? 'Ver también los devueltos' : 'Ver solo los abiertos';
      recargar();
    } }, 'Ver también los devueltos');

    vista.append(form, copias, aviso.nodo, el('div', { class: 'ba-barra' }, filtro), resultado);
    recargar();
  }

  // ===== Bibliotecario: libros y lectores =====
  // Las dos pantallas son iguales por dentro: un formulario que sirve para crear
  // y para editar, y una lista con botones en cada fila.
  function crearGestion(vista, { ruta, clave, campos, camposEdicion, nombre, textoBusqueda, columnas, acciones }) {
    const aviso = crearAviso();
    const zona = el('div');

    function mostrarCrear() {
      zona.replaceChildren(
        el('h4', { class: 'ba-titulo' }, `Registrar ${nombre}`),
        crearFormulario(campos, 'Registrar', async (datos, f) => {
          try {
            await pedir(ruta, 'POST', datos);
            aviso.bien(`Se registró el ${nombre}.`);
            f.reset();
            lista.recargar();
          } catch (err) {
            aviso.mal(err.message);
          }
        }));
    }

    function mostrarEditar(fila) {
      const form = crearFormulario(
        camposEdicion.map((c) => ({ ...c, value: fila[c.nombre] })),
        'Guardar cambios', async (datos) => {
          try {
            await pedir(`${ruta}/${fila[clave]}`, 'PUT', datos);
            aviso.bien('Cambios guardados.');
            mostrarCrear();
            lista.recargar();
          } catch (err) {
            aviso.mal(err.message);
          }
        });
      form.append(el('button', { type: 'button', class: 'secundario', onclick: mostrarCrear }, 'Cancelar'));
      zona.replaceChildren(el('h4', { class: 'ba-titulo' }, `Editar ${nombre} ${fila[clave]}`), form);
      form.querySelector('input').focus();
    }

    // Hace una petición, muestra el resultado y refresca la lista.
    async function hacer(mensaje, url, metodo, cuerpo) {
      try {
        await pedir(url, metodo, cuerpo);
        aviso.bien(mensaje);
        lista.recargar();
      } catch (err) {
        aviso.mal(err.message);
      }
    }

    const ctx = { zona, aviso, hacer, mostrarCrear, mostrarEditar };
    const lista = crearLista(ruta, textoBusqueda,
      [...columnas, ['Acciones', (fila) => grupo(...acciones(fila, ctx)), 'ba-junto']]);
    mostrarCrear();
    vista.append(zona, aviso.nodo, lista.nodo);
  }

  const botonEditar = (fila, ctx) =>
    el('button', { type: 'button', onclick: () => ctx.mostrarEditar(fila) }, 'Editar');

  function libros(vista) {
    const titulo = { nombre: 'titulo', etiqueta: 'Título', required: true };
    const autor = { nombre: 'autor', etiqueta: 'Autor', required: true };
    const categoria = { nombre: 'categoria', etiqueta: 'Categoría' };

    function agregarCopia(libro, { zona, hacer, mostrarCrear }) {
      const form = crearFormulario([
        { nombre: 'id_ejemplar', etiqueta: 'Código de la copia nueva', required: true, value: `${libro.isbn}-` },
      ], 'Agregar copia', async (datos) => {
        await hacer(`Copia ${datos.id_ejemplar} agregada.`, `/libros/${libro.isbn}/ejemplares`, 'POST', datos);
      });
      form.append(el('button', { type: 'button', class: 'secundario', onclick: mostrarCrear }, 'Cerrar'));
      zona.replaceChildren(el('h4', { class: 'ba-titulo' }, `Agregar copia de "${libro.titulo}"`), form);
      form.querySelector('input').focus();
    }

    crearGestion(vista, {
      ruta: '/libros', clave: 'isbn', nombre: 'libro',
      campos: [
        { nombre: 'isbn', etiqueta: 'ISBN (13 dígitos)', required: true, pattern: '[0-9]{13}', title: '13 dígitos, sin guiones' },
        titulo, autor, categoria,
        { nombre: 'editorial', etiqueta: 'Editorial' },
        { nombre: 'ano', etiqueta: 'Año', required: true, type: 'number', min: 1450, max: 2100 },
      ],
      camposEdicion: [titulo, autor, categoria],
      textoBusqueda: 'Buscar por título o autor',
      columnas: [
        ['ISBN', (l) => l.isbn],
        ['Título', (l) => l.titulo],
        ['Autor', (l) => l.autor],
        ['Categoría', (l) => l.categoria],
        ['Disponibles', (l) => l.ejemplares_disponibles],
      ],
      acciones: (l, ctx) => [
        botonEditar(l, ctx),
        el('button', { type: 'button', onclick: () => agregarCopia(l, ctx) }, 'Agregar copia'),
        botonConfirmar('Dar de baja', () =>
          ctx.hacer(`"${l.titulo}" quedó dado de baja.`, `/libros/${l.isbn}`, 'DELETE')),
      ],
    });
  }

  function lectores(vista) {
    const datosLector = [
      { nombre: 'nombre', etiqueta: 'Nombre completo', required: true },
      { nombre: 'direccion', etiqueta: 'Dirección' },
      { nombre: 'telefono', etiqueta: 'Teléfono', inputmode: 'tel' },
      { nombre: 'correo', etiqueta: 'Correo', type: 'email' },
    ];
    crearGestion(vista, {
      ruta: '/lectores', clave: 'documento', nombre: 'lector',
      campos: [
        { nombre: 'documento', etiqueta: 'Documento', required: true, inputmode: 'numeric',
          pattern: '[0-9]{6,15}', title: 'Entre 6 y 15 dígitos' },
        ...datosLector,
      ],
      camposEdicion: datosLector,
      textoBusqueda: 'Buscar por nombre o documento',
      columnas: [
        ['Documento', (u) => u.documento],
        ['Nombre', (u) => u.nombre],
        ['Teléfono', (u) => u.telefono],
        ['Correo', (u) => u.correo],
        ['Estado', (u) => (u.activo ? 'Activo' : 'De baja')],
      ],
      acciones: (u, ctx) => [
        botonEditar(u, ctx),
        u.activo
          ? botonConfirmar('Dar de baja', () =>
              ctx.hacer(`${u.nombre} quedó de baja.`, `/lectores/${u.documento}`, 'DELETE'))
          : el('button', { type: 'button', onclick: () =>
              ctx.hacer(`${u.nombre} quedó activo.`, `/lectores/${u.documento}`, 'PUT', { activo: true }) }, 'Reactivar'),
      ],
    });
  }

  // ===== Administrador: cuentas de bibliotecario =====
  function cuentas(vista) {
    const aviso = crearAviso();
    const resultado = el('div');

    const form = crearFormulario([
      { nombre: 'documento', etiqueta: 'Documento', required: true, inputmode: 'numeric',
        pattern: '[0-9]{6,15}', title: 'Entre 6 y 15 dígitos' },
      { nombre: 'nombre', etiqueta: 'Nombre completo', required: true },
      { nombre: 'correo', etiqueta: 'Correo', type: 'email' },
      { nombre: 'usuario', etiqueta: 'Usuario', required: true },
      { nombre: 'contrasena', etiqueta: 'Contraseña (mínimo 8)', required: true,
        type: 'password', minlength: 8, autocomplete: 'new-password' },
    ], 'Crear cuenta', async (datos, f) => {
      try {
        const c = await pedir('/cuentas', 'POST', datos);
        aviso.bien(`Cuenta ${c.nombre_usuario} creada para ${c.nombre}.`);
        f.reset();
        await recargar();
      } catch (err) {
        aviso.mal(err.message);
      }
    });

    async function cambiarEstado(c, activa) {
      try {
        await pedir(`/cuentas/${encodeURIComponent(c.nombre_usuario)}/estado`, 'PATCH', { activa });
        aviso.bien(`La cuenta ${c.nombre_usuario} quedó ${activa ? 'activa' : 'desactivada'}.`);
        await recargar();
      } catch (err) {
        aviso.mal(err.message);
      }
    }

    async function recargar() {
      try {
        resultado.replaceChildren(crearTabla(await pedir('/cuentas'), [
          ['Usuario', (c) => c.nombre_usuario],
          ['Nombre', (c) => c.nombre],
          ['Correo', (c) => c.correo],
          ['Estado', (c) => (c.activa ? 'Activa' : 'Desactivada')],
          ['Acciones', (c) => (c.activa
            ? botonConfirmar('Desactivar', () => cambiarEstado(c, false))
            : el('button', { type: 'button', onclick: () => cambiarEstado(c, true) }, 'Activar'))],
        ]));
      } catch (err) {
        resultado.replaceChildren(el('p', { class: 'error-msg' }, err.message));
      }
    }

    vista.append(el('h4', { class: 'ba-titulo' }, 'Crear cuenta'), form, aviso.nodo, resultado);
    recargar();
  }

  const PANTALLAS = { prestamos, libros, lectores, cuentas };
  window.addEventListener('vista-cargada', ({ detail }) => {
    PANTALLAS[detail.id]?.(document.getElementById(`vista-${detail.id}`));
  });
})();
