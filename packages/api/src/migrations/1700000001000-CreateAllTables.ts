import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migración completa que crea todas las tablas del sistema de trazabilidad
 * de cajas quirúrgicas según las entidades definidas.
 *
 * Orden de creación respeta dependencias de FK:
 * 1. Tablas independientes (contenedores_jerarquicos, cajas_quirurgicas)
 * 2. Tablas con dependencias de nivel 1 (items, reservas, ciclos)
 * 3. Tablas con dependencias de nivel 2 (registros, ordenes, notificaciones)
 * 4. Tablas con dependencias de nivel 3 (discrepancias, items_faltantes)
 */
export class CreateAllTables1700000001000 implements MigrationInterface {
  name = 'CreateAllTables1700000001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ─── Enum types ────────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TYPE "tipo_contenedor_enum" AS ENUM ('CASE', 'TRAY', 'MODULE', 'CADDY');
    `);
    await queryRunner.query(`
      CREATE TYPE "estado_caja_enum" AS ENUM (
        'EN_BODEGA', 'RESERVADA', 'EN_PREPARACION', 'EN_TRANSITO_HOSPITAL',
        'EN_ESTERILIZACION', 'EN_PABELLON', 'EN_RETORNO_ESTERILIZACION', 'EN_RETORNO_BODEGA'
      );
    `);
    await queryRunner.query(`
      CREATE TYPE "tipo_caja_enum" AS ENUM ('INSTRUMENTAL', 'IMPLANTES', 'MIXTA');
    `);
    await queryRunner.query(`
      CREATE TYPE "tipo_item_enum" AS ENUM ('PLACA', 'TORNILLO', 'INSTRUMENTO', 'IMPLANTE', 'ACCESORIO');
    `);
    await queryRunner.query(`
      CREATE TYPE "lateralidad_enum" AS ENUM ('DERECHA', 'IZQUIERDA');
    `);
    await queryRunner.query(`
      CREATE TYPE "clasificacion_item_enum" AS ENUM ('DESECHABLE', 'REUTILIZABLE');
    `);
    await queryRunner.query(`
      CREATE TYPE "estado_item_enum" AS ENUM (
        'DISPONIBLE', 'EN_CAJA', 'CONSUMIDO', 'PERDIDO', 'EN_INVESTIGACION', 'PENDIENTE_REPOSICION'
      );
    `);
    await queryRunner.query(`
      CREATE TYPE "grupo_tamano_enum" AS ENUM ('CORTO', 'MEDIO', 'LARGO', 'EXTRA_LARGO');
    `);
    await queryRunner.query(`
      CREATE TYPE "estado_ciclo_enum" AS ENUM ('ACTIVO', 'CERRADO_OK', 'CERRADO_CON_DISCREPANCIA');
    `);
    await queryRunner.query(`
      CREATE TYPE "punto_control_enum" AS ENUM (
        'BODEGA_SALIDA', 'ESTERILIZACION_RECEPCION', 'ESTERILIZACION_SALIDA',
        'PABELLON_RECEPCION', 'PABELLON_POST_CIRUGIA', 'ESTERILIZACION_RETORNO', 'BODEGA_RETORNO'
      );
    `);
    await queryRunner.query(`
      CREATE TYPE "estado_registro_fotografico_enum" AS ENUM (
        'PENDIENTE_ANALISIS', 'ANALIZADO', 'CONFIRMADO', 'FIRMADO'
      );
    `);
    await queryRunner.query(`
      CREATE TYPE "estado_reserva_enum" AS ENUM (
        'PENDIENTE_MEDICO', 'CONFIRMADA', 'EN_REPOSICION', 'CANCELADA'
      );
    `);
    await queryRunner.query(`
      CREATE TYPE "estado_orden_despacho_enum" AS ENUM (
        'GENERADA', 'EN_PREPARACION', 'DESPACHADA', 'CANCELADA'
      );
    `);
    await queryRunner.query(`
      CREATE TYPE "prioridad_orden_enum" AS ENUM ('NORMAL', 'URGENTE');
    `);
    await queryRunner.query(`
      CREATE TYPE "tipo_discrepancia_enum" AS ENUM (
        'ITEM_FALTANTE', 'ITEM_SOBRANTE', 'LATERALIDAD_INCORRECTA', 'MEDIDA_INCORRECTA', 'ITEM_DANADO'
      );
    `);
    await queryRunner.query(`
      CREATE TYPE "estado_discrepancia_enum" AS ENUM (
        'DETECTADA', 'EN_REVISION', 'RESUELTA', 'ESCALADA'
      );
    `);
    await queryRunner.query(`
      CREATE TYPE "clasificacion_faltante_enum" AS ENUM (
        'CONSUMIDO_JUSTIFICADO', 'PERDIDA_CONFIRMADA', 'PENDIENTE_CLASIFICACION'
      );
    `);
    await queryRunner.query(`
      CREATE TYPE "estado_item_faltante_enum" AS ENUM (
        'PENDIENTE_REPOSICION', 'REPUESTO', 'NO_REQUERIDO'
      );
    `);

    // ─── 1. contenedores_jerarquicos (auto-referencial) ───────────────
    await queryRunner.query(`
      CREATE TABLE "contenedores_jerarquicos" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "catalogoFabricanteId" uuid NOT NULL,
        "tipo" "tipo_contenedor_enum" NOT NULL,
        "codigo" varchar(100) NOT NULL,
        "descripcion" varchar(255) NOT NULL,
        "nivel" smallint NOT NULL,
        "padre_id" uuid,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_contenedores_jerarquicos" PRIMARY KEY ("id"),
        CONSTRAINT "FK_contenedor_padre" FOREIGN KEY ("padre_id")
          REFERENCES "contenedores_jerarquicos"("id") ON DELETE CASCADE
      );
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_contenedor_catalogo_codigo"
        ON "contenedores_jerarquicos" ("catalogoFabricanteId", "codigo");
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_contenedor_padre"
        ON "contenedores_jerarquicos" ("padre_id");
    `);

    // ─── 2. cajas_quirurgicas ─────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "cajas_quirurgicas" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "codigo" varchar(100) NOT NULL,
        "nombre" varchar(255) NOT NULL,
        "descripcion" text,
        "empresaId" uuid NOT NULL,
        "estado" "estado_caja_enum" NOT NULL DEFAULT 'EN_BODEGA',
        "tipo" "tipo_caja_enum" NOT NULL DEFAULT 'MIXTA',
        "catalogoFabricanteId" uuid,
        "contenedor_raiz_id" uuid,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cajas_quirurgicas" PRIMARY KEY ("id"),
        CONSTRAINT "FK_caja_contenedor_raiz" FOREIGN KEY ("contenedor_raiz_id")
          REFERENCES "contenedores_jerarquicos"("id") ON DELETE SET NULL
      );
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_caja_codigo_empresa"
        ON "cajas_quirurgicas" ("codigo", "empresaId");
    `);

    // ─── 3. contenido_maestro_items ───────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "contenido_maestro_items" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "caja_id" uuid NOT NULL,
        "contenedor_id" uuid,
        "codigoFabricante" varchar(100) NOT NULL,
        "descripcion" varchar(255) NOT NULL,
        "tipo" "tipo_item_enum" NOT NULL,
        "subtipo" varchar(100),
        "clasificacion" "clasificacion_item_enum" NOT NULL,
        "posicionReferencia" varchar(50),
        "cantidadEsperada" smallint NOT NULL DEFAULT 1,
        "longitud" decimal(6,2),
        "diametro" decimal(5,2),
        "lateralidad" "lateralidad_enum",
        "grupoTamano" "grupo_tamano_enum",
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_contenido_maestro_items" PRIMARY KEY ("id"),
        CONSTRAINT "FK_maestro_caja" FOREIGN KEY ("caja_id")
          REFERENCES "cajas_quirurgicas"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_maestro_contenedor" FOREIGN KEY ("contenedor_id")
          REFERENCES "contenedores_jerarquicos"("id") ON DELETE SET NULL
      );
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_maestro_caja" ON "contenido_maestro_items" ("caja_id");
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_maestro_contenedor" ON "contenido_maestro_items" ("contenedor_id");
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_maestro_codigo_caja" ON "contenido_maestro_items" ("codigoFabricante", "caja_id");
    `);

    // ─── 4. items_quirurgicos ─────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "items_quirurgicos" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "codigo" varchar(100) NOT NULL,
        "nombre" varchar(255) NOT NULL,
        "descripcion" text,
        "tipo" "tipo_item_enum" NOT NULL,
        "lateralidad" "lateralidad_enum",
        "medida" varchar(50),
        "diametro" decimal(4,1),
        "imagenesReferencia" jsonb NOT NULL DEFAULT '[]',
        "clasificacion" "clasificacion_item_enum" NOT NULL,
        "cantidadEsperada" int NOT NULL DEFAULT 1,
        "posicionEnCaddy" varchar(20),
        "estado" "estado_item_enum" NOT NULL DEFAULT 'DISPONIBLE',
        "cajaQuirurgicaId" uuid,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_items_quirurgicos" PRIMARY KEY ("id"),
        CONSTRAINT "FK_item_caja" FOREIGN KEY ("cajaQuirurgicaId")
          REFERENCES "cajas_quirurgicas"("id") ON DELETE SET NULL
      );
    `);

    // ─── 5. reservas ──────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "reservas" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "caja_id" uuid NOT NULL,
        "cirugia_id" uuid NOT NULL,
        "vendedor_id" uuid NOT NULL,
        "medico_id" uuid NOT NULL,
        "hospital_destino_id" uuid NOT NULL,
        "estado" "estado_reserva_enum" NOT NULL DEFAULT 'PENDIENTE_MEDICO',
        "completa" boolean NOT NULL DEFAULT false,
        "medico_acepta" boolean,
        "fecha_cirugia" TIMESTAMP WITH TIME ZONE NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_reservas" PRIMARY KEY ("id"),
        CONSTRAINT "FK_reserva_caja" FOREIGN KEY ("caja_id")
          REFERENCES "cajas_quirurgicas"("id") ON DELETE RESTRICT
      );
    `);

    // ─── 6. ciclos_logisticos ─────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "ciclos_logisticos" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "caja_id" uuid NOT NULL,
        "estado" "estado_ciclo_enum" NOT NULL DEFAULT 'ACTIVO',
        "reserva_id" uuid,
        "registro_bodega_salida_id" uuid,
        "registro_esterilizacion_recepcion_id" uuid,
        "registro_esterilizacion_salida_id" uuid,
        "registro_pabellon_recepcion_id" uuid,
        "registro_pabellon_post_cirugia_id" uuid,
        "registro_esterilizacion_retorno_id" uuid,
        "registro_bodega_retorno_id" uuid,
        "consumo_reportado" jsonb,
        "resultado_conciliacion" jsonb,
        "hospital_destino_id" uuid NOT NULL,
        "operador_despachador_id" uuid NOT NULL,
        "fecha_inicio" TIMESTAMP WITH TIME ZONE NOT NULL,
        "fecha_cierre" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ciclos_logisticos" PRIMARY KEY ("id"),
        CONSTRAINT "FK_ciclo_caja" FOREIGN KEY ("caja_id")
          REFERENCES "cajas_quirurgicas"("id") ON DELETE RESTRICT
      );
    `);

    // ─── 7. registros_fotograficos ────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "registros_fotograficos" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "caja_id" uuid NOT NULL,
        "ciclo_id" uuid NOT NULL,
        "punto_control" "punto_control_enum" NOT NULL,
        "operador_id" uuid NOT NULL,
        "imagen_keys" text[] NOT NULL,
        "resultado_ia" jsonb,
        "intento_numero" smallint NOT NULL DEFAULT 1,
        "confirmacion_manual" boolean NOT NULL DEFAULT false,
        "firma_digital_id" uuid,
        "estado" "estado_registro_fotografico_enum" NOT NULL DEFAULT 'PENDIENTE_ANALISIS',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_registros_fotograficos" PRIMARY KEY ("id"),
        CONSTRAINT "FK_registro_caja" FOREIGN KEY ("caja_id")
          REFERENCES "cajas_quirurgicas"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_registro_ciclo" FOREIGN KEY ("ciclo_id")
          REFERENCES "ciclos_logisticos"("id") ON DELETE RESTRICT
      );
    `);

    // ─── 8. ordenes_despacho ──────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "ordenes_despacho" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "reserva_id" uuid NOT NULL,
        "caja_id" uuid NOT NULL,
        "bodega_origen_id" uuid NOT NULL,
        "hospital_destino_id" uuid NOT NULL,
        "estado" "estado_orden_despacho_enum" NOT NULL DEFAULT 'GENERADA',
        "prioridad" "prioridad_orden_enum" NOT NULL DEFAULT 'NORMAL',
        "eta" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ordenes_despacho" PRIMARY KEY ("id"),
        CONSTRAINT "FK_orden_reserva" FOREIGN KEY ("reserva_id")
          REFERENCES "reservas"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_orden_caja" FOREIGN KEY ("caja_id")
          REFERENCES "cajas_quirurgicas"("id") ON DELETE RESTRICT
      );
    `);

    // ─── 9. notificaciones_medico ─────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "notificaciones_medico" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "reserva_id" uuid NOT NULL,
        "medico_id" uuid NOT NULL,
        "caja_id" uuid NOT NULL,
        "contenido" jsonb NOT NULL,
        "respuesta" boolean,
        "fecha_respuesta" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notificaciones_medico" PRIMARY KEY ("id"),
        CONSTRAINT "FK_notificacion_reserva" FOREIGN KEY ("reserva_id")
          REFERENCES "reservas"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_notificacion_caja" FOREIGN KEY ("caja_id")
          REFERENCES "cajas_quirurgicas"("id") ON DELETE RESTRICT
      );
    `);

    // ─── 10. discrepancias ────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "discrepancias" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "ciclo_id" uuid NOT NULL,
        "caja_id" uuid NOT NULL,
        "tipo" "tipo_discrepancia_enum" NOT NULL,
        "estado" "estado_discrepancia_enum" NOT NULL DEFAULT 'DETECTADA',
        "clasificacion" "clasificacion_faltante_enum",
        "punto_deteccion" "punto_control_enum" NOT NULL,
        "item_id" uuid NOT NULL,
        "evidencia_fotografica_id" uuid NOT NULL,
        "registro_referencia_id" uuid NOT NULL,
        "descripcion" text,
        "resolucion" text,
        "resuelto_por_id" uuid,
        "fecha_resolucion" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_discrepancias" PRIMARY KEY ("id"),
        CONSTRAINT "FK_discrepancia_ciclo" FOREIGN KEY ("ciclo_id")
          REFERENCES "ciclos_logisticos"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_discrepancia_caja" FOREIGN KEY ("caja_id")
          REFERENCES "cajas_quirurgicas"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_discrepancia_item" FOREIGN KEY ("item_id")
          REFERENCES "items_quirurgicos"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_discrepancia_evidencia" FOREIGN KEY ("evidencia_fotografica_id")
          REFERENCES "registros_fotograficos"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_discrepancia_referencia" FOREIGN KEY ("registro_referencia_id")
          REFERENCES "registros_fotograficos"("id") ON DELETE RESTRICT
      );
    `);

    // ─── 11. items_faltantes ──────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "items_faltantes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "caja_id" uuid NOT NULL,
        "reserva_id" uuid NOT NULL,
        "item_maestro_id" uuid NOT NULL,
        "es_critico" boolean NOT NULL DEFAULT false,
        "probabilidad_uso" decimal(5,4) NOT NULL,
        "estado" "estado_item_faltante_enum" NOT NULL DEFAULT 'PENDIENTE_REPOSICION',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_items_faltantes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_faltante_caja" FOREIGN KEY ("caja_id")
          REFERENCES "cajas_quirurgicas"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_faltante_reserva" FOREIGN KEY ("reserva_id")
          REFERENCES "reservas"("id") ON DELETE RESTRICT
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop tables in reverse order of dependencies
    await queryRunner.query(`DROP TABLE IF EXISTS "items_faltantes" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "discrepancias" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "notificaciones_medico" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ordenes_despacho" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "registros_fotograficos" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ciclos_logisticos" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "reservas" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "items_quirurgicos" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "contenido_maestro_items" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "cajas_quirurgicas" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "contenedores_jerarquicos" CASCADE`);

    // Drop enum types
    await queryRunner.query(`DROP TYPE IF EXISTS "estado_item_faltante_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "clasificacion_faltante_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "estado_discrepancia_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "tipo_discrepancia_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "prioridad_orden_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "estado_orden_despacho_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "estado_reserva_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "estado_registro_fotografico_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "punto_control_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "estado_ciclo_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "grupo_tamano_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "estado_item_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "clasificacion_item_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "lateralidad_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "tipo_item_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "tipo_caja_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "estado_caja_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "tipo_contenedor_enum"`);
  }
}
