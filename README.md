# PrimeBet

Analítica deportiva con probabilidades por jugador y por partido: fútbol (24 competiciones: grandes ligas, Champions, Europa League, Conference, Copa del Rey, segundas divisiones, más ligas europeas y americanas), NBA, NFL, MLB y tenis (ATP/WTA), con Apuestas top, Mejores cuotas (por franjas de 1,10 a 2,00), Crea tu apuesta y **La escalera de Yirenkyi**.

## Uso

```powershell
npm run update   # descarga datos nuevos (con caché) y recalcula probabilidades
npm start        # servidor en http://localhost:5173 que actualiza los datos solo (cada 15 min; cada 5 si hay partidos en juego)
```

Variables opcionales: `UPDATE_MIN=10` cambia el intervalo y `NO_AUTO_UPDATE=1` desactiva la actualización automática.

## Estructura

- `scripts/collect.mjs`: recoge datos de ESPN (fichas de partido, box scores, lesiones y cuotas) y de la MLB Stats API, y los guarda en `data/raw.json`. La caché va en `data/cache/`.
- `scripts/model.mjs`: motor de probabilidades (ajuste por rival, localía, minutos y titularidad; Poisson/binomial negativa/normal; Elo para el tenis). Genera `public/data.js`.
- `public/`: la web (HTML/CSS/JS sin dependencias).

Las probabilidades son estimaciones, no garantías. Solo +18. Más información en [jugarbien.es](https://www.jugarbien.es).

## Compartir la web

**Online para todos (recomendado): GitHub Pages.** El flujo `.github/workflows/update.yml` descarga datos cada 30 minutos, recalcula y publica `public/` en GitHub Pages.

1. Crea un repositorio en GitHub y sube el proyecto (los datos generados no se suben: ver `.gitignore`).
2. En el repositorio: *Settings → Pages → Source: GitHub Actions*.
3. En *Actions*, abre "Actualizar y publicar PrimeBet" y pulsa *Run workflow*. La web queda en `https://<usuario>.github.io/<repositorio>/`.
4. Para que tus amigos editen el proyecto: *Settings → Collaborators → Add people*.

Con una cuenta gratuita, GitHub Pages necesita que el repositorio sea **público** (y así Actions también es gratis). La web la puede ver cualquiera que tenga el enlace.

**En tu misma WiFi:** con `npm start`, la consola muestra una dirección tipo `http://192.168.1.x:5173` que funciona en cualquier móvil u ordenador de la misma red (Windows puede pedir permiso en el firewall la primera vez).
