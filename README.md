# App Overland

App web para diseñar rutas de overland, pensada primero para Chile. Es gratuita, de código abierto y guarda los viajes en tu dispositivo.

## Qué hace

- **Mapa:** tocas dos lugares y la ruta se traza sola. Arrastras la línea para desviarla, por ejemplo hacia una huella. Muestra el perfil de altura, y lee y escribe GPX.
- **Días:** cada campamento cierra un día. Calcula kilómetros, horas al volante y altura, y avisa si te pasas de horas, si no alcanza el estanque, si hay reservas pendientes o si la ruta cruza una frontera.
- **Costos:** suma la bencina según la superficie y los demás gastos, en pesos chilenos, dólares o pesos argentinos.
- **Equipaje:** listas para fin de semana, altiplano y Patagonia, y litros de agua según personas y días.

Los viajes se guardan solos en el navegador. En **Mis viajes** puedes exportar un respaldo para moverlos a otro equipo.

## Límites conocidos

- Calcular una ruta nueva y ver zonas del mapa que no has abierto necesita conexión. Las rutas ya calculadas se abren sin ella.
- Los caminos vienen de OpenStreetMap. Puede faltar una huella o el tipo de superficie, y el mapa no sabe si un camino está cortado. Confirma siempre con gente de la zona.

## Desarrollo

Necesitas Node 22 o superior.

```sh
npm install
npm run dev     # abre la app en http://localhost:5173
npm test
npm run build
```

Los cálculos del viaje están en `src/lib/planner.ts` y las consultas de rutas en `src/lib/routing.ts`.

Para traducir la app, copia `src/i18n/es.ts`, traduce los textos y agrega el idioma en `src/i18n/index.ts`.

## Servicios y licencias

- Mapa de [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://www.openmaptiles.org/), datos de [OpenStreetMap](https://www.openstreetmap.org/copyright).
- Rutas y alturas de [Valhalla](https://github.com/valhalla/valhalla), en el servidor público de FOSSGIS. Es un servicio de uso moderado: la app hace una consulta a la vez, con más de un segundo entre ellas.
- El código tiene licencia [MIT](LICENSE).
