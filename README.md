# Presupuesto Familiar

App web instalable en el iPhone (PWA) para manejar el presupuesto y los gastos de la familia. Todos los datos se guardan en el propio teléfono (almacenamiento local del navegador); no hay servidor, cuentas ni envío de información.

## Qué hace

- **Inicio**: gasto del mes contra el presupuesto, promedio diario, proyección de cierre, gasto por categoría, cuotas de préstamos del mes y últimos movimientos.
- **Gastos (explorador con filtros)**: registro manual (monto, fecha, comercio, categoría, cuenta/tarjeta, ITBIS, nota). Filtros por **categoría**, **tarjeta o cuenta usada**, **fecha del gasto**, **fecha de registro** (cuándo se anotó), **forma de pago** (manual, Apple Pay, importado) y texto; agrupación de la lista por día del gasto, categoría, tarjeta, fecha de registro o forma de pago; total y desglose por categoría y tarjeta; exportar a CSV lo filtrado.
- **Apple Pay (registro automático)**: Apple Pay no es una cuenta: es la forma de pagar con sus tarjetas. Una automatización de Atajos («Transacción» → «Abrir URL» con `?ap=Importe&c=Comercio&t=Tarjeta`) abre la app y el gasto **queda registrado solo** en la tarjeta correcta (se reconoce por los últimos 4 dígitos o por el nombre), con la categoría sugerida según el comercio. Abajo aparece un aviso para cambiar la categoría o deshacerlo. Con `&rev=1` abre el formulario para revisar antes de guardar. Deduplica si el mismo pago llega dos veces.
- **Cuentas y patrimonio (una sola pestaña, multimoneda)**: tarjetas de crédito (banco, últimos 4, **una o varias monedas** con su balance a pagar a la fecha en cada una, límite, día de corte, vencimiento del pago y opción **«se puede usar a plazos»** con interés anual), cuentas corrientes y de ahorro (banco, últimos 4, saldo), efectivo, **préstamos** (saldo, tasa, plazo, día de pago; se vinculan a la tabla de amortización y su saldo sale de ella) e inversiones (institución, instrumento, monto invertido, valor actual, tasa, vencimiento y ganancia). Resumen de patrimonio neto = disponible + inversiones − deudas (las monedas extranjeras se convierten con las tasas de Ajustes). Los préstamos viven aquí, no en una pestaña aparte.
- **Moneda al registrar**: si la tarjeta tiene más de una moneda, el formulario de gasto pide la moneda; el gasto guarda su moneda, la tasa usada y su equivalente en moneda base. Con la tarjeta a plazos aparece **¿a cuántas cuotas?** y la cuota mensual estimada (con el interés de la tarjeta).
- **Transferencias y pagos**: traspasos entre cuentas propias y pagos de tarjetas (en la moneda de la tarjeta, también multimoneda), préstamos y deudas personales. Al guardar ajusta los saldos (origen baja; destino sube si es cuenta o baja si es deuda); al eliminar, los saldos vuelven atrás. Con un préstamo vinculado a su tabla, el pago solo sale de la cuenta origen: el saldo del préstamo lo lleva la tabla.
- **Deudas personales (deudas con terceros)**: tipo de cuenta «Deuda personal» en Cuentas (monto que debo, a quién, cuota y fecha de vencimiento opcionales, nota); entra al patrimonio como deuda y se paga desde «Transferir o pagar → Pago de deuda».
- **Gastos fijos (recurrentes)**: plantillas con monto, categoría, cuenta, cada N días / semanas / meses / años y próxima fecha; se pueden registrar automáticamente al llegar la fecha o quedar como pendientes con recordatorio; «Registrar ahora» los anota cuando quieras. Muestra el equivalente mensual y anual.
- **Vencimientos y recordatorios**: al abrir la app, tarjeta «Próximos pagos» en Inicio con los vencimientos de tarjetas (vencimiento del pago), préstamos, deudas con fecha y gastos fijos, con los días que faltan; se puede apagar o cambiar cuántos días antes avisar; descarga un `.ics` con alertas para el Calendario del iPhone.
- **Importar estado de cuenta**: OFX/QFX, CSV (con mapeo de columnas y orden de fecha) o texto pegado; detecta duplicados, ignora abonos/pagos y sugiere categoría por comercio.
- **Categorías y presupuestos (pestaña Categorías)**: 18 categorías básicas, creación de categorías propias (también con «＋ Nueva» desde el formulario de gasto), tope mensual por categoría, emoji y marca de ITBIS por categoría; resumen del mes contra el presupuesto total y barra por categoría.
- **Reporte semanal**: semana de lunes a domingo; total, comparación con la semana anterior, por categoría con porcentajes, día más alto, presupuesto del mes, últimas 4 semanas. Botones para **enviar por correo** (abre la app de correo con asunto y texto), copiar, compartir o descargar CSV.
- **Préstamos (dentro de Cuentas)**: cuota fija (francés) o capital fijo (alemán), seguro mensual opcional, tabla de amortización completa y edición por cuota: **tasa** (de ese mes o desde ese mes), **monto del interés de ese mes** y **abono extra** a capital. Cuotas pagadas editables para calcular el saldo actual. Se crea desde Cuentas → ＋ → Préstamo, o desde un préstamo existente → «Ver tabla de amortización».
- **ITBIS y retención**: la marca de ITBIS por categoría alimenta el registro de gastos; las escalas de ISR y el ITBIS siguen en `js/finance.js` y en Ajustes.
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
js/app-import.js       importación de estados de cuenta
js/app-report.js       reporte semanal
js/app-more.js         transferencias y pagos, gastos fijos (recurrentes) y vencimientos (.ics)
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
