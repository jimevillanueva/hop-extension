# Política de privacidad de Hop

Última actualización: 1 de diciembre de 2026

Hop es una extensión de Chrome que muestra, en las páginas de Booking.com y Airbnb, qué tan
fácil es llegar a cada alojamiento en transporte público.

## Resumen

Hop no tiene servidores propios, no pide que crees una cuenta y no recopila, vende ni comparte
datos personales. Todo lo que guardás queda en tu navegador.

## Qué información usa la extensión

**Datos de los alojamientos que mirás.** En las páginas de resultados y de alojamientos de
Booking.com y Airbnb, Hop lee el nombre, la ubicación (coordenadas) y el precio de los
alojamientos que aparecen en pantalla. Para obtener las coordenadas también lee las respuestas
que esas mismas páginas reciben de sus propios servidores. Esa información se procesa en tu
navegador para calcular la evaluación y no se envía a ningún servidor de Hop.

**Tus preferencias de viaje.** La ciudad de destino, el punto de llegada (aeropuerto o
terminal), los horarios de llegada y salida, y si viajás con valija. Se guardan localmente con
`chrome.storage.local`.

**Alojamientos guardados.** Los alojamientos que elegís guardar para comparar, junto con su
evaluación. Se guardan localmente con `chrome.storage.local`.

**Caché de paradas.** Para no repetir consultas, Hop guarda localmente las paradas de
transporte de las zonas que ya consultó.

Hop no lee tu historial de navegación, tus datos de inicio de sesión, tus datos de pago ni el
contenido de páginas que no sean de Booking.com o Airbnb.

## Qué se envía fuera de tu navegador

Para saber qué paradas de metro, tren y colectivo hay cerca de un alojamiento, Hop consulta
servidores públicos de Overpass, que ofrecen datos de OpenStreetMap:

- overpass-api.de
- overpass.private.coffee
- overpass.kumi.systems

Cada consulta incluye únicamente las coordenadas de la zona que se está analizando. No incluye
tu nombre, tu cuenta, tus fechas de viaje ni ningún identificador. Como en cualquier conexión
de internet, esos servidores pueden ver tu dirección IP; cada uno tiene su propia política de
privacidad.

Si tocás un enlace para ver una ruta o buscar alojamientos, se abre Google Maps o Booking.com
en una pestaña nueva, y a partir de ahí rigen las políticas de esos sitios.

## Permisos

- **storage:** guardar tus preferencias, tus alojamientos guardados y la caché de paradas.
- **Acceso a booking.com y airbnb:** leer los alojamientos de la página y mostrar la
  evaluación junto a cada uno.
- **Acceso a los servidores de Overpass:** consultar las paradas de transporte cercanas.

## Cómo borrar tus datos

Podés quitar alojamientos guardados desde la pestaña "Guardados" de la extensión. Al
desinstalar Hop, Chrome elimina todos los datos que la extensión guardó.

## Cambios

Si esta política cambia, se publicará la versión nueva en esta misma página con su fecha.

## Contacto

[TU EMAIL DE CONTACTO]
