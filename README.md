# Presupuesto Familiar

App web instalable en el iPhone (PWA) para manejar el presupuesto y los gastos de la familia. Todos los datos se guardan en el propio teléfono (almacenamiento local del navegador); no hay servidor, cuentas ni envío de información.

## Qué hace

- **Inicio**: gasto del mes contra el presupuesto, promedio diario, proyección de cierre, gasto por categoría, cuotas de préstamos del mes y últimos movimientos.
- **Gastos (explorador con filtros)**: registro manual (monto, fecha, comercio, categoría, cuenta/tarjeta, ITBIS, nota). Filtros por **categoría**, **tarjeta o cuenta usada**, **fecha del gasto**, **fecha de registro** (cuándo se anotó), **forma de pago** (manual, Apple Pay, importado) y texto; agrupación de la lista por día del gasto, categoría, tarjeta, fecha de registro o forma de pago; total y desglose por categoría y tarjeta; exportar a CSV lo filtrado.
- **Apple Pay (registro automático)**: Apple Pay no es una cuenta: es la forma de pagar con sus tarjetas. Una automatización de Atajos («Transacción» → «Abrir URL» con `?ap=Importe&c=Comercio&t=Tarjeta`) abre la app y el gasto **queda registrado solo** en la tarjeta correcta (se reconoce por los últimos 4 dígitos o por el nombre), con la categoría sugerida según el comercio. Abajo aparece un aviso para cambiar la categoría o deshacerlo. Con `&rev=1` abre el formulario para revisar antes de guardar. Deduplica si el mismo pago llega dos veces.
- **Cuentas y patrimonio**: tarjetas de crédito (banco, últimos 4, límite, deuda, día de corte y de pago), cuentas corrientes y de ahorro (banco, últimos 4, saldo), efectivo, préstamos (saldo, tasa, plazo, cuota; se vinculan a la tabla de amortización y el saldo sale de ella) e inversiones (institución, instrumento, monto invertido, valor actual, tasa, vencimiento y ganancia). Resumen de patrimonio neto = disponible + inversiones − deudas. Los préstamos creados en la pestaña Préstamos se agregan solos como cuenta.
- **Importar estado de cuenta**: OFX/QFX, CSV (con mapeo de columnas y orden de fecha) o texto pegado; detecta duplicados, ignora abonos/pagos y sugiere categoría por comercio.
- **Categorías y presupuestos**: 18 categorías básicas, creación de categorías propias (también con «＋ Nueva» desde el formulario de gasto) y tope mensual por categoría.
- **Reporte semanal**: semana de lunes a domingo; total, comparación con la semana anterior, por categoría con porcentajes, día más alto, presupuesto del mes, últimas 4 semanas. Botones para **enviar por correo** (abre la app de correo con asunto y texto), copiar, compartir o descargar CSV.
- **Préstamos**: cuota fija (francés) o capital fijo (alemán), seguro mensual opcional, tabla de amortización completa y edición por cuota: **tasa** (de ese mes o desde ese mes), **monto del interés de ese mes** y **abono extra** a capital. Cuotas pagadas editables para calcular el saldo actual.
- **Impuestos (RD)**: retención de ISR de asalariados con escalas DGII 2026 (Res. DDG-AR1-2026-00001) y 2027 (Ley 30-26), tramos editables, AFP/SFS editables; calculadora de ITBIS; e ITBIS contenido en los gastos del mes.
- **Respaldo**: exportar/restaurar JSON completo, exportar gastos a CSV, borrar todo.

## Estructura

```
index.html             estructura de la app
styles.css             estilos (móvil primero, modo claro y oscuro)
manifest.webmanifest   metadatos PWA (nombre, íconos, pantalla completa)
sw.js                  service worker: caché sin conexión
js/finance.js          préstamos (tabla de amortización), ISR e ITBIS — funciones puras
js/parsers.js          lectura de OFX/QFX, CSV y texto — funciones puras
js/app-core.js         estado local, navegación, Inicio y Gastos
js/app-expense.js      formulario de gasto, Apple Pay, categorías
js/app-accounts.js     cuentas, tarjetas, préstamos, inversiones y patrimonio
js/app-loans.js        préstamos y edición por cuota
js/app-tax.js          impuestos
js/app-import.js       importación de estados de cuenta
js/app-report.js       reporte semanal
js/app-settings.js     ajustes, Apple Pay, respaldo, eventos
icons/                 íconos de la app
```

## Publicar en GitHub Pages

1. Crear un repositorio (por ejemplo `presupuesto-familiar`).
2. Subir el contenido de esta carpeta a la rama `main`.
3. En el repositorio: Settings → Pages → Source: *Deploy from a branch*, rama `main`, carpeta `/ (root)` → Save.
4. En unos minutos queda en `https://<usuario>.github.io/presupuesto-familiar/`.
5. En el iPhone: abrir esa dirección en Safari → Compartir → **Agregar a pantalla de inicio**.

Al cambiar archivos, subir también `sw.js` con el nombre de caché siguiente (`pf-v2`, `pf-v3`…) para que el teléfono descargue la versión nueva.

## Atajos del iPhone

- **Apple Pay**: Atajos → Automatización → ＋ → Transacción (Compra, tus tarjetas) → acción «Abrir URL» → `https://<usuario>.github.io/presupuesto-familiar/?ap=Importe&c=Comercio&t=Tarjeta`, insertando las variables Importe, Comercio y Tarjeta de la transacción. El gasto se registra solo; la tarjeta se reconoce por los últimos 4 dígitos o el nombre, y si no, se usa la tarjeta elegida en Ajustes → Apple Pay.
- **Reporte semanal**: Atajos → Automatización → Día y hora (lunes 8:00) → «Abrir URL» → `…?v=reporte`.
