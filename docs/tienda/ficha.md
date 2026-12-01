# Ficha para la Chrome Web Store

Textos listos para copiar en el panel de desarrollador.

## Ficha de la tienda

**Nombre** (sale del manifest)
Hop - Conectividad y Transporte para Alojamientos

**Descripción breve** (sale del manifest, máx. 132 caracteres)
Mirá en Booking y Airbnb qué tan fácil es llegar a cada alojamiento en transporte público desde el aeropuerto o la terminal.

**Categoría:** Viajes

**Idioma:** Español

**Descripción detallada**

¿El alojamiento es lindo y barato, pero queda a tres transbordos del aeropuerto? Hop te lo dice antes de reservar.

Mientras buscás en Booking.com o Airbnb, Hop evalúa cada alojamiento según qué tan fácil es llegar en transporte público y te lo muestra con un semáforo: bien conectado, regular o difícil.

CÓMO FUNCIONA
1. Abrí Hop y elegí tu destino, de dónde llegás (aeropuerto o terminal), tus horarios y si viajás con valija.
2. Buscá alojamiento en Booking.com o Airbnb como siempre.
3. Junto a cada resultado vas a ver la evaluación de Hop. Al entrar a un alojamiento, una tarjeta te muestra el detalle.

QUÉ TIENE EN CUENTA
• Paradas de metro, tren y colectivo cercanas al alojamiento.
• La ruta desde el aeropuerto o la terminal.
• Si el trayecto es práctico con valija.
• Si hay transporte en tu horario de llegada y de salida, incluso de noche.

ADEMÁS
• Guardá alojamientos y comparalos en una tabla.
• Mirá qué zonas conviene elegir en cada ciudad.
• Abrí la ruta en Google Maps con un toque.

CIUDADES DISPONIBLES
Madrid, Barcelona, Roma, París, Londres, Ámsterdam, Lisboa, Atenas, Milán, Berlín, Viena, Praga, Buenos Aires, Nueva York y Tokio.

PRIVACIDAD
Hop no tiene cuentas ni servidores propios. Tus preferencias y alojamientos guardados quedan en tu navegador. Los datos de paradas vienen de OpenStreetMap.

Hop es un proyecto independiente y no está afiliado a Booking.com ni a Airbnb.

**Imágenes**
- Ícono de la tienda (128×128): `public/icons/icon-128.png`
- Captura 1 (1280×800): `docs/tienda/captura-1-popup.png`
- Recomendado: sumar una captura real de Booking con el semáforo de Hop junto a los resultados, a 1280×800.

## Pestaña "Prácticas de privacidad"

**Propósito único**
Mostrar, en las páginas de Booking.com y Airbnb, qué tan fácil es llegar a cada alojamiento en transporte público.

**Justificación del permiso storage**
Guarda en el navegador las preferencias de viaje del usuario (destino, punto de llegada, horarios, valija), los alojamientos que elige guardar para comparar y una caché de paradas de transporte.

**Justificación de los permisos de host**
- booking.com y dominios de airbnb: la extensión lee el nombre, la ubicación y el precio de los alojamientos que el usuario está viendo e inserta la evaluación junto a cada uno. Un script en el contexto de la página lee las respuestas JSON que el propio sitio recibe, únicamente para obtener las coordenadas de los alojamientos listados; no modifica las respuestas ni las envía a ningún servidor.
- overpass-api.de, overpass.private.coffee, overpass.kumi.systems: servidores públicos de datos de OpenStreetMap. Se consultan las paradas de transporte cercanas enviando solo coordenadas.

**¿Usa código remoto?** No. Todo el código está incluido en el paquete.

**Uso de datos** (qué marcar)
- Contenido del sitio web: sí (lee los alojamientos de las páginas de Booking y Airbnb).
- Ubicación, información personal, salud, finanzas, autenticación, comunicaciones, historial web, actividad del usuario: no.
- Marcar las tres declaraciones: no se venden datos a terceros, no se usan para fines ajenos al propósito único, no se usan para determinar solvencia ni para préstamos.

**URL de la política de privacidad**
La dirección pública donde quede publicado `docs/privacidad.md`.
