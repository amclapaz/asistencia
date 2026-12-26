// Punto de entrada: conecta las pantallas con el router y arranca la sesión.
import { iniciarRouter, registrarVistas } from "./router.js";
import { iniciarSesionModulo, googleListo } from "./sesion.js";
import { iniciarTema } from "./tema.js";
import { icono } from "./iconos.js";
import { $ } from "./util.js";
import { pintarInicio } from "./vistas/inicio.js";
import { pintarLista } from "./vistas/lista.js";
import { pintarActos, pintarDiscrepancias, pintarFicha } from "./vistas/admin.js";
import { pintarResumen } from "./vistas/informes.js";

registrarVistas({ inicio: pintarInicio, lista: pintarLista, actos: pintarActos, discrepancias: pintarDiscrepancias, resumen: pintarResumen, ficha: pintarFicha });
// Lo que se queda fijo al desplazarse (el contador de la lista) se coloca justo debajo de la cabecera
const cabecera = document.querySelector(".cabecera");
new ResizeObserver(() => document.documentElement.style.setProperty("--alto-cabecera", cabecera.offsetHeight + "px")).observe(cabecera);
iniciarRouter();
$("salir").prepend(icono("salir"));
iniciarTema();
if (document.startViewTransition) document.documentElement.classList.add("con-vt");
iniciarSesionModulo();

const gsi = document.createElement("script");
gsi.src = "https://accounts.google.com/gsi/client";
gsi.async = true;
gsi.onload = googleListo;
document.head.append(gsi);
