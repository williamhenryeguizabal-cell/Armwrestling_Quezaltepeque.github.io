# Panel administrativo · Armwrestling Quezaltepeque

Este proyecto conserva el sitio estático y añade un CMS ligero conectado a Supabase. No requiere Node, npm ni un servidor propio: el sitio público y el panel se publican como archivos estáticos. Supabase proporciona autenticación, base de datos y almacenamiento de imágenes.

## Qué incluye

- `admin/index.html`: panel privado con acceso de propietario.
- `admin/admin.js` y `admin/admin.css`: autenticación, resumen, formularios CRUD y diseño adaptable.
- `supabase/schema.sql`: tablas, vistas, permisos y políticas RLS de propietario único.
- `supabase/seed.sql`: carga inicial de atletas, evento y combates transcritos del sitio actual.
- `supabase/double-elimination-upgrade.sql`: migración para habilitar el cuadro completo de doble eliminación en una base ya existente.
- `supabase/profile-ranking-upgrade.sql`: separa el récord de vendettas y reinicia el ranking automáticamente al finalizar cada torneo.
- `supabase-config.js`: URL, clave pública y UID de propietario. Se completa durante la instalación.
- `aq-public.js` y `aq-public.css`: puente para sincronizar ranking, perfiles, eventos y datos de contacto con las páginas públicas.
- `perfil.html`: plantilla dinámica para atletas nuevos; los diez perfiles antiguos conservan sus URLs.

La clave `anon`/publishable de Supabase se usa en el navegador y no es una contraseña. **Nunca coloques una clave `service_role` o `secret` en `supabase-config.js`, en HTML o en JavaScript público.** La protección de escrituras está en RLS y en las políticas de Storage, no en ocultar botones.

## Instalación de Supabase

1. Crea un proyecto en Supabase. Guarda la contraseña de base de datos fuera del repositorio.
2. En **Authentication → Users**, crea manualmente tu única cuenta propietaria. Usa un correo que controles y una contraseña larga y única. No se incluye registro público en el panel.
3. Copia el **UID** del usuario propietario.
4. Abre `supabase/schema.sql`. Comprueba que el UID dentro de `public.is_aq_owner()` coincida con el usuario propietario. Si es otro usuario, reemplaza ese UUID antes de ejecutar el archivo completo desde **SQL Editor**.
5. Ejecuta `supabase/seed.sql` desde **SQL Editor** para cargar los datos de partida. El seed está preparado para no duplicar el bloque principal si se vuelve a ejecutar.
6. En **Project Settings → API**, copia la Project URL y la clave pública `anon`/publishable.
7. Edita `supabase-config.js`:

   ```js
   window.AQ_SUPABASE_CONFIG = {
     url: 'https://TU_PROYECTO.supabase.co',
     anonKey: 'TU_CLAVE_PUBLICA_ANON_O_PUBLISHABLE',
     ownerUid: 'EL_UID_DE_TU_USUARIO_AUTH'
   };
   ```

8. En **Authentication → Settings / Auth Providers**, desactiva los registros de usuarios (sign-ups). Crea o recupera cuentas solamente desde el panel de Supabase. El panel no tiene función de registro.
9. Publica los archivos necesarios para ejecutar la web y el panel, manteniendo `admin/`, `detalles-tops/` y `fotos/`. No necesitas publicar la carpeta `supabase/`: contiene los scripts de instalación y es preferible mantenerla fuera del directorio público. El archivo `admin/index.html` será accesible en `/admin/`.
10. Abre `/admin/`, inicia sesión y comprueba las secciones de atletas, eventos, combates y datos del club.

> Las políticas SQL contienen el UID real de propietario y son la barrera de seguridad. `ownerUid` en el archivo JavaScript solo evita que una cuenta distinta vea el panel; no reemplaza RLS. Si cambias de propietario, actualiza la función `public.is_aq_owner()` y el archivo de configuración.

## Actualizar una instalación que ya existe

Si Supabase ya está configurado con la versión anterior, **no vuelvas a ejecutar el seed ni las migraciones que ya aplicaste**. Si aún no aplicaste la doble eliminación, ejecuta `supabase/double-elimination-upgrade.sql` una vez. Después ejecuta `supabase/profile-ranking-upgrade.sql` una sola vez. La segunda migración conserva resultados y participantes, excluye los combates de torneo del récord de los perfiles y prepara las posiciones finales para el ranking.

## Subida de imágenes y permisos de Storage

Las imágenes se cargan en el bucket público `aq-media` con rutas únicas y `upsert: false`. Esto requiere únicamente una política `INSERT` para el propietario en `storage.objects`; no se concede lectura/listado de objetos ni permisos de escritura a visitantes. El panel verifica que la sesión autenticada corresponda al UID de propietario antes de subir.

Si tu instalación no tiene la política correcta, ejecuta `supabase/storage-upload-fix.sql` una sola vez desde Supabase → SQL Editor. La política se limita al UID de propietario configurado en `supabase-config.js`.

## Uso del panel

### Atletas

Puedes crear, editar, archivar y volver a activar atletas; modificar ranking, peso, altura, edad, estilo, mano dominante, país, indicadores, biografía y logros; y subir fotografías JPG, PNG o WEBP de hasta 8 MB. Los perfiles nuevos enlazan a `perfil.html?slug=...`. Los diez perfiles existentes conservan las rutas `detalles-tops/topN.html`.

El slug no cambia al editar el nombre para no romper la URL pública. Si deseas retirar un atleta, archívalo en lugar de borrarlo: sus resultados históricos deben conservarse.

### Eventos y torneos

Al crear un evento, elige uno de estos formatos:

- **Vendetta / jornada:** registra de antemano los enfrentamientos desde la sección «Combates». Las tarjetas públicas incluyen las fotografías y los resultados.
- **Torneo · Doble eliminación:** crea el evento, selecciona a los participantes publicados y pulsa «Guardar inscritos». Después usa «Generar cuadro completo». El sistema mezcla a los atletas y genera desde el principio la llave de ganadores, la llave de perdedores y la gran final. Si el total no es potencia de dos, distribuye pases directos automáticamente.

En el cuadro, cada enfrentamiento muestra a los dos competidores o de qué combate provendrán. Cuando termine una pelea, selecciona el ganador y guarda el resultado; el ganador avanza por su llave y el perdedor cae a la llave de perdedores. Un atleta queda eliminado después de dos derrotas. Si el campeón de la llave de perdedores gana la primera gran final, se habilita automáticamente una final de reinicio; de lo contrario, el torneo termina.

Los resultados de este cuadro se guardan también en `matches` para conservar el historial público del evento, pero se marcan como combates de torneo y **no aparecen en el historial ni en el récord de los perfiles**. Los perfiles cuentan únicamente vendettas. Para evitar desincronizar el torneo, los resultados se editan desde el propio cuadro, no desde el historial general. Si necesitas corregir un resultado antes de finalizarlo, «Reiniciar cuadro» elimina los combates generados por ese cuadro y conserva la lista de inscritos para volver a sortear. El límite actual es de 64 participantes. Los torneos antiguos que ya se sortearon con eliminación directa conservan su historial y no se convierten automáticamente.

Al finalizar la gran final (incluida la final de reinicio cuando sea necesaria), el sistema reconstruye el ranking desde cero: el campeón queda #1, el subcampeón #2 y los demás participantes se ordenan según el orden en que fueron eliminados en la llave de perdedores. Los atletas que no participaron en ese torneo quedan sin posición hasta el siguiente ranking. El panel y la página pública mostrarán las posiciones nuevas automáticamente. La migración no recalcula torneos que ya se habían finalizado antes de instalarla; el ranking se aplicará cuando finalice un torneo posterior.

Cambia fecha, horario, ubicación, formato, estado, descripción, portada, visibilidad y destacado desde el formulario del evento. Eliminar un evento conserva los combates, pero elimina su lista de participantes.

### Combates

Un combate de vendetta puede vincular dos atletas registrados o un atleta y un rival externo. Cuando se registra un ganador, la vista `athlete_records` calcula el récord de cada atleta a partir de las vendettas publicadas. Los combates de torneo no entran en este cálculo. Editar o eliminar una vendetta vuelve a calcular el récord automáticamente.

### Datos del club

Edita WhatsApp, redes, lugar y horario de entrenamiento, lema, descripción SEO, textos principales de Inicio/Nosotros/Contacto y las imágenes generales de logotipo, portada y página Nosotros. Las imágenes se cargan en el bucket `aq-media`; los textos y enlaces se sincronizan en las páginas públicas.

### Respaldo

En **Datos del club → Exportar respaldo JSON** puedes descargar atletas, eventos, combates, participantes, el cuadro completo de torneos y ajustes. Guarda ese archivo en un lugar privado. Es una exportación; no es una restauración automática.

## Modelo de datos

- `athletes`: datos y presentación pública de cada atleta.
- `events`: eventos del club.
- `matches`: resultados individuales; los registros de dos atletas se representan una sola vez. Incluye la fase/ronda y el orden de los emparejamientos sorteados.
- `event_participants`: atletas inscritos en cada torneo, posición aleatoria y pase directo cuando el grupo es impar.
- `tournament_bracket_matches`: estructura de ambas llaves, fuentes de cada enfrentamiento, avances, resultados y estado de la gran final.
- `club_settings`: único registro de información general y textos principales de Inicio, Nosotros y Contacto.
- `athlete_records`: vista de compatibilidad para el récord de mano derecha.
- `athlete_hand_records`: vista con una fila por atleta y mano (derecha/izquierda), sin mezclar victorias, derrotas ni empates.
- Storage `aq-media`: fotografías públicas; lectura de archivos mediante URL pública y escritura reservada al UID propietario.

Los visitantes pueden leer únicamente atletas activos/publicados, eventos y combates publicados, además de los datos públicos del club. Solamente el UID propietario puede insertar, actualizar o eliminar registros y subir, actualizar o borrar fotografías.

## Datos iniciales que conviene revisar antes de publicar

Se transcribieron los valores que aparecen en el sitio actual. Durante la revisión se detectaron diferencias entre secciones, por lo que no deben considerarse datos verificados:

- **Duvan:** el ranking principal muestra 110 kg; su ficha individual muestra 100 kg. El seed usa 100 kg, tomado de la ficha.
- **Steven:** su ficha muestra récord 1–0 y una victoria contra Lobo. La página de eventos también lo muestra como ganador contra Douglas el 11 de octubre de 2026, pero esa pelea no aparece en su historial individual. El seed registra ambos resultados, por lo que el récord calculado será 2–0.
- **Daniel:** el HTML del historial contiene una fila duplicada o mal formada en la versión de escritorio/móvil; el seed conserva solo un combate contra Michael el 11 de octubre.
- Los indicadores de fuerza, velocidad, resistencia y técnica se cargaron según las cifras que aparecen en las fichas. Son valoraciones del sitio, no mediciones estandarizadas.

Verifica esos registros en el panel antes de tomar la base como fuente definitiva.

## Funcionamiento sin Supabase

Mientras `supabase-config.js` conserve los valores de ejemplo, el sitio público sigue mostrando el contenido estático original. El panel muestra una pantalla de configuración. Cuando se completa la configuración y se importa el SQL, las páginas consultan Supabase y reemplazan sus bloques de ranking, perfiles y eventos cuando hay datos disponibles. Si una consulta pública falla, el HTML estático permanece como respaldo.

## Publicación

Publica la carpeta del sitio, conservando `admin/`, `detalles-tops/`, `fotos/` y los archivos JavaScript/CSS. Puedes dejar fuera `supabase/`, porque contiene únicamente scripts SQL de instalación; conserva una copia privada. No publiques archivos locales `.env`, contraseñas, dumps privados ni claves `service_role`.

## Ranking automático de vendettas

Ejecuta `supabase/profile-and-vendetta-ranking-fix.sql` una sola vez, después
de las migraciones de torneos y `profile-ranking-upgrade.sql`. No vuelvas a
correr `schema.sql` ni `seed.sql` en un proyecto que ya tiene datos.

Al guardar por primera vez un resultado publicado de una vendetta 1 vs 1, el
ranking se actualiza en la base de datos. Si gana el atleta con peor número de
TOP, se intercambian los puestos. Si gana un atleta sin TOP frente a uno con
TOP N, ocupa N, el perdedor pasa a N+1 y los que estaban debajo bajan una plaza.
Si gana quien ya tenía mejor puesto, el ranking queda igual. Torneos y empates
no afectan el ranking de vendettas.

Los resultados que ya tenían ganador antes de instalar esta migración no se
reprocesan retroactivamente. Una vez aplicado el efecto de una vendetta, el
panel bloquea cambiar atletas, evento o ganador y no permite borrar ese combate;
fecha, marcador, notas y visibilidad siguen siendo editables.


## Soporte de mano derecha e izquierda

La actualización `supabase/two-hand-system-upgrade.sql` añade ranking independiente por mano. Ejecutarla una sola vez en Supabase SQL Editor antes de desplegar esta versión. Los resultados antiguos se clasifican como mano derecha; la mano izquierda inicia sin posiciones hasta que se administren o se dispute un torneo de izquierda.
