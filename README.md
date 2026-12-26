# Asistencia a actos · AMC Ntra. Sra. de la Paz

Control de asistencia a procesiones y conciertos. Web estática (GitHub Pages, módulos ES sin compilar) + Google Apps Script.
**Este repositorio es público: no contiene correos, ids de hojas ni claves.** Los datos viven solo en la hoja «Asistencia» (acceso restringido a administradores).

## Reglas
- Cada músico tiene dos marcas por acto: la suya («Estoy aquí») y la del administrador/responsable.
- Estado: marca del administrador o responsable = asistió (aunque el músico no haya marcado) · solo la del músico = por validar · ninguna = no asistió. La validación del administrador prevalece y se guarda aparte.
- La identidad sale siempre de la sesión del servidor. Un músico solo marca la suya y solo ve la suya.
- Un acto está programado, celebrado o anulado (lo cambia un administrador). Marcarlo como celebrado es definitivo: ya no se edita, se elimina ni se anula (su lista sí se puede corregir). Solo los celebrados cuentan en el resumen y en los porcentajes. Los actos de tipo «Prueba» funcionan igual, pero se pueden eliminar aunque estén celebrados. Los terminados sin cerrar se avisan a los administradores.
- La pestaña `Historial` guarda quién cambió qué y cuándo. No se borran filas: un acto eliminado por un administrador desaparece de la aplicación, pero queda en la hoja como `BORRADO` (para recuperarlo, vaciar su columna «Anulado»).

## Puesta en marcha (una vez)
1. Crear una hoja de cálculo nueva «Asistencia», compartida solo con los administradores.
2. Extensiones > Apps Script: pegar `servidor/Codigo.gs`. En Configuración del proyecto > Propiedades del script, añadir `PARTITURAS_ID` (id de la hoja «Partituras»).
   Opcional: `MARGEN_ANTES_MIN` (60) y `MARGEN_DESPUES_H` (6).
   **Sesión compartida con partituras**: pon en `SESION_SECRETO` el MISMO valor que tiene el servidor de partituras (cópialo a mano de sus propiedades; nunca va en un repo). Así quien entra en partituras y pulsa «Asistencia a actos» no vuelve a iniciar sesión. Si los valores difieren, cada web pide su propio inicio de sesión (no falla nada más).
   Ejecuta `inicializar()` DESPUÉS de poner el secreto, o no hace nada con él si ya existe.
3. Ejecutar `autorizar()` y luego `inicializar()` (crea Actos, Asistencias, Historial, Responsables y el secreto de sesión).
4. Implementar > Nueva implementación > Aplicación web (ejecutar como yo; acceso: cualquiera). Copiar la URL `/exec` en `config.js` (`API_URL`).
   Tras cambiar el código, publicar VERSIÓN NUEVA (la URL no cambia).
5. En la consola de Google Cloud, el cliente OAuth ya admite el origen `https://amclapaz.github.io` (el mismo de la plataforma de partituras).
6. Responsables de lista (opcional): añadir su correo y nombre en la pestaña `Responsables`.

## Ramas y pruebas
- `main` es lo que se publica (GitHub Pages sirve solo `main`). `develop` es la rama de pruebas. Nunca se sube directo a `main`.
- Flujo: `develop` -> rama `feat/...` -> PR a `develop` -> probar en local -> PR de `develop` a `main`.
- Probar en local: `git switch develop && git pull`, luego `python -m http.server 8000` (o Live Server) y abrir `http://localhost:8000/` (siempre `localhost`, no `127.0.0.1`).
  El cliente OAuth de Google debe tener autorizados `http://localhost` y `http://localhost:PUERTO` de cada puerto que se use; si sale `origin_mismatch`, falta alguno.
  Con usuario y contraseña se entra desde cualquier origen.
- La web local usa el servidor y la hoja REALES. En pruebas, crear un acto «Prueba» y anularlo después.
  Un cambio en `servidor/Codigo.gs` afecta a producción en cuanto se publica versión nueva en Apps Script, aunque la web siga en `develop`.
- Cada pantalla tiene su dirección (`#/actos`, `#/resumen`, `#/lista/<acto>`, `#/ficha/<id>`). Un enlace pide entrar si no hay sesión en la pestaña y luego abre esa pantalla; los permisos los sigue comprobando el servidor. En la de un músico no va su correo.
- Las dos webs comparten origen (`amclapaz.github.io`) y sesión (`sessionStorage`): se pasa de una a otra con «Asistencia a actos» y «Partituras» sin volver a entrar, se haya iniciado sesión en cualquiera de las dos; «Salir» cierra ambas.
  Si el servidor rechaza la sesión de partituras, asistencia no la vuelve a usar. Solo funciona en la misma pestaña (no en una nueva).
  Para probarlo en local, arrancar el servidor en la carpeta que contiene `asistencia/` y `plataforma/` y abrir `http://localhost:8000/plataforma/`.

## Estructura
`index.html` · `config.js` · `css/` (capas tokens/base/componentes/vistas) · `js/` (`main`, `sesion`, `api`, `router` (historial, barra y consultas recordadas), `estado`, `util`, `excel`, `vistas/{inicio,lista,admin,informes}`) · `servidor/Codigo.gs`.
