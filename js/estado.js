// Estado compartido de la aplicación. Un solo objeto mutable que importan todos los módulos.
export const S = {
  sesion: "",     // token de sesión que emite nuestro servidor
  correo: "",
  datos: null,    // última respuesta de inicio: {nombre, admin, responsable, musico, mis, actos, instrumentos, ahora, margenes}
  turno: 0        // contador para descartar respuestas de pantallas que ya no se ven
};
