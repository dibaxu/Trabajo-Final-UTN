import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { OpenAPIObject } from '@nestjs/swagger';

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Administración de emprendimiento de impresión 3D')
    .setDescription(
      'Contrato de la API del proyecto final UTN. Todas las rutas llevan el prefijo /api. ' +
        'Las operaciones de acceso son públicas cuando así se indica; las demás requieren un accessToken Bearer y un perfil activo. ' +
        'El acceso es por invitación y el MVP asigna ADMINISTRADOR a los miembros. ' +
        'Los cuerpos rechazan propiedades desconocidas. Los ejemplos contienen valores ficticios. ' +
        'El documento enumera los endpoints implementados.',
    )
    .setVersion('0.1.0')
    .setOpenAPIVersion('3.0.3')
    .addServer('/', 'Mismo origen que el servidor de la API')
    .addTag('Auth', 'Ingreso, sesiones, perfil y recuperación del acceso.')
    .addTag(
      'Users',
      'Invitaciones y administración de miembros. Requiere ADMINISTRADOR activo.',
    )
    .addTag('Products', 'Consulta y administración del catálogo de productos.')
    .addTag(
      'Reports',
      'Resumen económico y dashboard. Requiere ADMINISTRADOR activo.',
    )
    .addTag(
      'Expenses',
      'Gastos operativos, categorías y anulación. Requiere ADMINISTRADOR activo.',
    )
    .addTag(
      'Costs',
      'Tarifas, simulación, estimaciones históricas y selección del costo vigente.',
    )
    .addTag(
      'Sales',
      'Ventas mayoristas y minoristas, anulaciones y devoluciones.',
    )
    .addTag(
      'Inventory',
      'Producción, ajustes, existencias e historial de movimientos.',
    )
    .addTag(
      'Product Categories',
      'Consulta y administración de categorías de productos.',
    )
    .addTag('Health', 'Disponibilidad de la API y PostgreSQL; acceso público.')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description:
        'Access token devuelto por login, verify, refresh o password. En Authorize pegar solo el token, sin el prefijo Bearer.',
    })
    .build();

  return SwaggerModule.createDocument(app, config, {
    autoTagControllers: false,
  });
}

export function setupOpenApi(app: INestApplication): void {
  SwaggerModule.setup('api/docs', app, () => createOpenApiDocument(app), {
    jsonDocumentUrl: 'api/docs-json',
    yamlDocumentUrl: 'api/docs-yaml',
    customSiteTitle: 'API UTN · Documentación',
    swaggerOptions: {
      displayOperationId: true,
      displayRequestDuration: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
      persistAuthorization: false,
      validatorUrl: null,
    },
  });
}
