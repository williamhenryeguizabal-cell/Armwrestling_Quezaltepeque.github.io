# Armwrestling Quezaltepeque

Sitio web estático del club con panel administrativo conectado a Supabase.

- Guía completa de instalación y administración: [`README_ADMIN.md`](README_ADMIN.md)
- Sitio público: `index.html`
- Panel privado: `admin/index.html`
- Esquema y datos iniciales: `supabase/schema.sql` y `supabase/seed.sql`

Para el uso público, conserva la estructura de carpetas al publicar. Para habilitar el panel y la sincronización de datos, sigue todos los pasos de `README_ADMIN.md`.


**Torneos:** para una base de datos ya existente, aplica las migraciones pendientes en orden: `supabase/double-elimination-upgrade.sql` (si aún no la ejecutaste) y `supabase/profile-ranking-upgrade.sql`. No vuelvas a ejecutar `seed.sql` ni migraciones que ya aplicaste.

## Actualización: perfiles y ranking por vendettas

Para la versión de esta entrega, ejecutar en Supabase SQL Editor el archivo
`supabase/profile-and-vendetta-ranking-fix.sql`, una sola vez, después de haber
aplicado `profile-ranking-upgrade.sql` y las migraciones de torneos anteriores.
No volver a ejecutar `schema.sql` ni `seed.sql` sobre una instalación existente.

Los perfiles cargan el atleta de forma independiente de los ajustes generales.
Si la consulta falla, la propia página muestra el diagnóstico de Supabase. Los
perfiles y el récord consultan únicamente vendettas; los torneos permanecen en
sus cuadros y no afectan los récords individuales.

El resultado publicado de una nueva vendetta aplica una sola vez estas reglas:
- Si gana quien tenía el TOP numéricamente más alto (peor puesto), ambos
  intercambian posiciones.
- Si gana un atleta sin TOP ante uno rankeado en N, el ganador pasa a N, el
  perdedor baja a N+1 y las posiciones inferiores se desplazan una plaza.
- Si gana quien ya tenía mejor TOP, o ambos carecen de TOP, no hay movimiento.
- Empates, rivales externos, torneos y resultados no publicados no modifican
  el ranking.

Una vez aplicado el efecto al ranking, el panel permite editar datos secundarios
pero bloquea cambiar atletas, evento o ganador, y bloquea eliminar ese resultado.
Esto evita que una edición vuelva a aplicar o deshaga accidentalmente los puestos.

## Corrección de persistencia de perfiles (3 de diciembre de 2026)

Esta versión mantiene un único contenedor `<main id="aq-profile-live">` durante toda la vida de la página. La ficha del atleta se renderiza en ese contenedor y las consultas posteriores de récord/historial ya no pueden reemplazarla completa cuando fallan. Los errores secundarios se muestran dentro de la sección de historial.

**No requiere una nueva migración SQL.** Conserva las migraciones anteriores ya aplicadas en Supabase. Para actualizar, sustituye los archivos locales por los de este ZIP, conserva `.git` y prueba `perfil.html?slug=william` antes de publicar.


## Sistema de doble mano (mano derecha e izquierda)

Antes de desplegar la versión que incorpora ambos rankings, ejecuta una sola vez `supabase/two-hand-system-upgrade.sql` en Supabase SQL Editor. La mano derecha conserva la columna `ranking_position` y todos los puestos/resultados históricos se interpretan como mano derecha. La mano izquierda utiliza `ranking_position_left` y comienza sin posiciones: no se copian ni duplican los TOP existentes. En cada vendetta se elige la mano del combate; cada torneo usa una única mano seleccionada al crearlo. Los récords, historiales y cambios de ranking se calculan por separado. `athlete_records` conserva el récord derecho por compatibilidad y `athlete_hand_records` devuelve una fila por atleta y mano.
