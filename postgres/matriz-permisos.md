# Matriz de permisos (Hito 5)

Esquema `biblioteca`. Todos los roles tienen `USAGE` sobre el esquema. Una celda vacía significa ningún permiso. Los roles tienen prefijo `bib_`.

| Objeto | Lector | Bibliotecario | Administrador | Auditor | Login |
|---|---|---|---|---|---|
| Vista `catalogo` | SELECT | | | | |
| Función `prestamos_de(documento)` | EXECUTE | | | | |
| `libro` | | SELECT, INSERT, UPDATE | | | |
| `ejemplar` | | SELECT, INSERT | | | |
| Vista `lectores` | | SELECT, INSERT, UPDATE | | | |
| Función `en_mora` | | EXECUTE | | | |
| `prestamo`, `devolucion` | | SELECT | | | |
| `registrar_prestamo` | | EXECUTE | | | |
| `registrar_devolucion` | | EXECUTE | | | |
| Vista `cuentas_bibliotecario` | | | SELECT | | |
| `crear_cuenta_bibliotecario` | | | EXECUTE | | |
| `cambiar_estado_cuenta` | | | EXECUTE | | |
| Reportes: `top_libros`, `lectores_que_mas_leen`, `morosos`, `avisos_mora` | | | | SELECT | |
| Función `datos_login(nombre_usuario)` | | | | | EXECUTE |
| Tablas `usuario` y `cuenta` | | | | | |

## Por qué

- El lector ve el catálogo y su historial por vistas y funciones, sin acceso a las tablas de préstamos de los demás.
- El bibliotecario escribe préstamos y devoluciones solo con los procedimientos, que validan las reglas.
- El administrador crea y desactiva cuentas por procedimientos, y nunca ve los hashes.
- El auditor lee los reportes como vistas, sin acceso a las tablas.
- El login obtiene el hash de una cuenta a la vez con una función; ningún perfil puede leer la columna `contrasena`.
