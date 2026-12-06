# Manual de usuario

Guía para usar la aplicación de administración de **Ohana del Sur** (impresión 3D): productos, costos, stock, ventas y usuarios. Está pensada para quien administra el emprendimiento, no requiere conocimientos técnicos y funciona en computadora, tablet y celular.

> **Modo demostración.** Si la aplicación se abre con el aviso "modo demo", los datos son de ejemplo y se guardan solo en ese navegador (el banner permite restablecerlos). Las cuentas de prueba son `admin@demo.com` / `Admin1234` (administrador) y `operador@demo.com` / `Operador1234` (operador, con menos permisos).

> **Módulos que todavía no están disponibles con el servidor real.** Hasta que el backend los publique, **Gastos** y **Resumen** aparecen en el menú como "pronto" y no se pueden abrir. El resto de este manual funciona con datos reales.

## 1. Primeros pasos

### Aceptar la invitación y crear la contraseña

El acceso es **solo por invitación**: no existe registro público.

1. Un administrador te invita desde **Usuarios** (ver el punto 8). Te llega un correo con el botón **Aceptar invitación**.
2. Al abrir el enlace, la aplicación verifica la invitación. El enlace **sirve una sola vez**.
3. Elegí tu contraseña (entre 12 y 128 caracteres) y repetila. Si el servidor la rechaza, corregila en la misma pantalla sin volver a abrir el correo.
4. Al guardar, entrás directamente a la aplicación. A partir de ahí ingresás con tu correo y tu contraseña.

Si el enlace dice que no es válido o venció, pedile a un administrador que te **reenvíe la invitación**.

### Iniciar y cerrar sesión

Ingresá correo y contraseña en la pantalla de acceso. La sesión se renueva sola mientras la uses; si vence, la aplicación te lleva de nuevo al acceso. Para salir, usá **Salir** en el menú.

### Olvidé mi contraseña

En la pantalla de acceso elegí **Olvidé mi contraseña**, escribí tu correo y revisá la bandeja: te llega un enlace para elegir una contraseña nueva. Por seguridad, la aplicación responde lo mismo aunque el correo no exista.

### Cómo se organiza la aplicación

El menú (a la izquierda en la computadora; desplegable en el celular) tiene: **Resumen**, **Ventas**, **Stock**, **Productos**, **Costos**, **Gastos** y **Usuarios**. Lo que no corresponde a tu rol no se muestra. Las fechas se ven como día/mes/año y los importes en pesos.

## 2. Productos

Menú **Productos**. Es el catálogo del emprendimiento.

- **Buscar y filtrar:** por nombre o código, por categoría y por estado (activos / inactivos).
- **Nuevo producto:** botón **Nuevo producto**. Obligatorios: nombre y categoría. Opcionales: código interno (único), descripción, precio de referencia y costo.
- **Editar:** tocá un producto, cambiá los datos y guardá.
- **Desactivar:** en lugar de borrar, un producto se **desactiva** (y se vuelve a **Activar** cuando haga falta). Un producto inactivo no se puede vender y no aparece en el stock, pero conserva todo su historial (ventas, movimientos, estimaciones).
- **Categorías:** botón **Categorías** para crear, renombrar o desactivar. Los nombres no se pueden repetir (sin distinguir mayúsculas).

**Costo actual.** Es el costo de la **estimación vigente** del producto (ver el punto 4) o, si todavía no hay ninguna, el costo que cargaste a mano. Cambiar el costo de un producto **no altera ventas anteriores**: cada venta guarda el costo con el que se hizo.

> Con el servidor real, el peso del producto y la imagen todavía no se guardan (el peso se carga en cada estimación). El formulario muestra solo los campos disponibles.

## 3. Stock

Menú **Stock**.

- **Existencias:** cantidad disponible de cada producto activo. Se calcula con todos los movimientos registrados. Se puede filtrar por texto, categoría y disponibilidad (con stock / sin stock).
- **Registrar producción:** botón **Registrar producción** → producto, cantidad (entero mayor que cero) y una observación opcional. Suma unidades al stock.
- **Ajustar** *(solo administradores)*: corrige el stock (aumenta o disminuye) y **exige un motivo**. No permite dejar el stock en negativo.
- **Movimientos** *(solo administradores)*: historial completo, con filtros por producto, tipo y fechas. Cada fila indica quién lo hizo y cuándo; los movimientos de ventas muestran el enlace a la venta.

**Tipos de movimiento:** Producción, Venta, Devolución, Anulación, Ajuste positivo y Ajuste negativo. Los movimientos **nunca se editan ni se borran**: una corrección es un movimiento nuevo.

## 4. Costos

Menú **Costos**, con tres solapas.

### Estimador

Calcula cuánto cuesta fabricar una pieza y sugiere precios de venta.

1. Elegí el **producto**.
2. Completá los datos de la pieza: peso (g), precio del filamento ($/kg), tiempo de impresión (horas y minutos), consumo eléctrico (W), costo del kWh, desgaste por hora, horas de trabajo manual, valor de la hora y costos extras. Las tarifas se precargan con la **configuración vigente** (ver **Parámetros**).
3. El resultado se muestra al instante: desglose (material, electricidad, desgaste, mano de obra y extras), **costo total** y **precios sugeridos**: Mayorista (×2), Ganancia media (×3), Estándar (×4) y Minorista (×5).
4. **Guardar estimación** la agrega al historial del producto. **La primera estimación de un producto queda vigente automáticamente.**

El servidor vuelve a calcular el resultado al guardar con las mismas fórmulas, así que no depende de lo que muestre el navegador. Cada componente se redondea a centavos (mitad hacia arriba) y el total es la suma de los componentes ya redondeados.

### Historial

Todas las estimaciones guardadas, con sus parámetros, resultado, autor y fecha. Con **Marcar como vigente** elegís cuál define el **costo actual** del producto. Guardar una estimación nueva **no** cambia la vigente por sí sola.

### Parámetros *(solo administradores)*

Tarifas generales (filamento, electricidad, desgaste y hora de trabajo) y desde cuándo rigen. Una configuración nueva **no borra las anteriores** y las estimaciones ya guardadas conservan los valores que usaron.

## 5. Ventas

Menú **Ventas**.

### Registrar una venta

1. **Nueva venta**.
2. Elegí el **tipo de venta**: Mayorista o Minorista (obligatorio).
3. Con **Agregar producto** sumá cada producto (los que no tienen stock aparecen deshabilitados). Para cada uno indicá **cantidad** y **precio de venta** (se sugiere el precio de referencia, pero podés cambiarlo).
4. Elegí el **costo aplicado**: la **estimación vigente** u otra estimación del historial, o un **costo manual**. Queda guardado en la venta aunque después cambie el costo del producto.
5. Se muestran el total y el margen. **Confirmar venta**.

Al confirmar, **se descuenta el stock automáticamente**. Si alguna cantidad supera lo disponible, la venta no se registra y se indica qué producto no alcanza.

### Ver ventas

El listado muestra las ventas de un período (por defecto, el mes actual) y se filtra por fechas, tipo y estado. Al abrir una venta ves el detalle: productos, precios, costos, margen, quién la registró, devoluciones y, si corresponde, el motivo de la anulación.

**Estados:** Confirmada, Anulada, Devolución parcial y Devuelta.

### Anular una venta *(solo administradores)*

Dentro de la venta, **Anular venta**, con un **motivo** obligatorio. Se devuelven todas las unidades al stock y la venta queda registrada como anulada (no se borra). Solo se puede anular una venta **confirmada y sin devoluciones**; una venta anulada no puede anularse otra vez.

### Registrar una devolución *(solo administradores)*

Dentro de la venta, **Registrar devolución**: elegí qué productos y cuántas unidades vuelven y escribí el motivo. No se pueden devolver más unidades que las vendidas ni las que ya se devolvieron. Las unidades vuelven al stock y el estado pasa a Devolución parcial o Devuelta. Una venta anulada no admite devoluciones.

Los totales originales de la venta no se modifican: el estado y las cantidades devueltas permiten calcular los resultados netos.

## 6. Gastos *(pendiente de publicación en el servidor)*

Permite registrar gastos del emprendimiento por fecha y categoría, con importe y descripción, modificarlos y **anularlos** (no se borran). Hasta que el backend lo publique aparece como "pronto". En modo demostración se puede probar.

## 7. Resumen *(pendiente de publicación en el servidor)*

Indicadores de un período: ingresos, costos, margen bruto, gastos, resultado neto y unidades vendidas, con el desglose Mayorista/Minorista, los productos más vendidos y los gastos por categoría. Las ventas anuladas no cuentan y las devoluciones restan unidades, ingresos y costo. Hasta que el backend lo publique aparece como "pronto". En modo demostración se puede probar.

## 8. Usuarios *(solo administradores)*

Menú **Usuarios**.

- **Invitar persona:** correo y nombre, y **Enviar invitación**. La persona recibe un correo con el enlace (ver "Primeros pasos"). Mientras no la acepte figura con la etiqueta **Invitación pendiente**; para reenviarla, volvé a invitar el mismo correo.
- **Habilitar / Deshabilitar:** una persona deshabilitada no puede ingresar, pero su historial se conserva. No podés cambiar tu propio acceso.
- En esta versión todos los miembros son administradores; el rol no se cambia desde la pantalla.

## 9. Preguntas frecuentes

**¿Por qué no puedo vender un producto?** Está inactivo, o no hay stock suficiente. Registrá producción o corregí el stock con un ajuste.

**¿Puedo borrar una venta o un movimiento?** No, por diseño. Se anulan o se corrigen con un movimiento nuevo para conservar el historial.

**¿Qué pasa con las ventas viejas si cambio el costo o el precio de un producto?** Nada: cada venta guarda sus propios precios y costos.

**¿Qué diferencia hay entre el costo manual y la estimación?** La estimación se calcula con los datos de la pieza y queda en el historial; el costo manual es un valor que escribís vos. Al vender podés elegir cualquiera de los dos.

**Vi un mensaje "No se pudo conectar con el servidor".** Revisá tu conexión y reintentá. Si persiste, avisá al equipo técnico (ver [despliegue](despliegue.md)).
