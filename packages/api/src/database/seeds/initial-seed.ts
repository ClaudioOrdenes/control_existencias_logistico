import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../data-source';

/**
 * Seeder de datos iniciales para desarrollo y pruebas.
 * Crea: empresas (simuladas por UUID), cajas quirúrgicas, items,
 * contenedores jerárquicos y datos simulados de usuarios por rol.
 */

// ─── IDs fijos para referencia cruzada ──────────────────────────────────

// Empresas (simuladas como UUIDs, no hay tabla propia aún)
const EMPRESA_SYNTHES = '11111111-1111-1111-1111-111111111111';
const EMPRESA_STRYKER = '22222222-2222-2222-2222-222222222222';
const EMPRESA_MEDARTIS = '33333333-3333-3333-3333-333333333333';

// Usuarios simulados por rol
const USERS = {
  VENDEDOR: '00000000-0000-0000-0000-000000000001',
  LOGISTICA: '00000000-0000-0000-0000-000000000002',
  BODEGA: '00000000-0000-0000-0000-000000000003',
  ESTERILIZACION: '00000000-0000-0000-0000-000000000004',
  PABELLON: '00000000-0000-0000-0000-000000000005',
  ADMIN: '00000000-0000-0000-0000-000000000006',
};

// Hospitales simulados (referenciados en ciclos logísticos y reservas)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const HOSPITAL_1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

// Catálogo de fabricante simulado
const CATALOGO_EVOS_MINI = 'cccccccc-cccc-cccc-cccc-cccccccccc01';

// Contenedores (jerarquía: Case → Tray → Module → Caddy)
const CONT_CASE_ID = 'dddddddd-dddd-dddd-dddd-dddddddddd01';
const CONT_TRAY_1_ID = 'dddddddd-dddd-dddd-dddd-dddddddddd02';
const CONT_MODULE_1_ID = 'dddddddd-dddd-dddd-dddd-dddddddddd03';
const CONT_CADDY_1_ID = 'dddddddd-dddd-dddd-dddd-dddddddddd04';

// Cajas quirúrgicas
const CAJA_1_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeee01';
const CAJA_2_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeee02';
const CAJA_3_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeee03';
const CAJA_4_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeee04';

async function seed() {
  const dataSource = new DataSource(dataSourceOptions);
  await dataSource.initialize();

  const queryRunner = dataSource.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    // ─── 1. Contenedores jerárquicos (CASE → TRAY → MODULE → CADDY) ──
    await queryRunner.query(`
      INSERT INTO "contenedores_jerarquicos" ("id", "catalogoFabricanteId", "tipo", "codigo", "descripcion", "nivel", "padre_id")
      VALUES
        ('${CONT_CASE_ID}', '${CATALOGO_EVOS_MINI}', 'CASE', 'EVOS-MINI-CASE-001', 'EVOS Mini Fragment Case', 1, NULL),
        ('${CONT_TRAY_1_ID}', '${CATALOGO_EVOS_MINI}', 'TRAY', 'EVOS-MINI-TRAY-001', 'General Instrument Tray', 2, '${CONT_CASE_ID}'),
        ('${CONT_MODULE_1_ID}', '${CATALOGO_EVOS_MINI}', 'MODULE', 'EVOS-MINI-MOD-001', 'Screw Module 2.0/2.4mm', 3, '${CONT_TRAY_1_ID}'),
        ('${CONT_CADDY_1_ID}', '${CATALOGO_EVOS_MINI}', 'CADDY', 'EVOS-MINI-CADDY-001', 'Cortex Screw Caddy 2.0mm', 4, '${CONT_MODULE_1_ID}')
      ON CONFLICT DO NOTHING;
    `);

    // ─── 2. Cajas quirúrgicas (diferentes estados) ────────────────────
    await queryRunner.query(`
      INSERT INTO "cajas_quirurgicas" ("id", "codigo", "nombre", "descripcion", "empresaId", "estado", "tipo", "catalogoFabricanteId", "contenedor_raiz_id")
      VALUES
        ('${CAJA_1_ID}', 'CQ-EVOS-MINI-001', 'EVOS Mini Fragment System - Set A', 'Sistema de placas y tornillos para fragmentos pequeños', '${EMPRESA_SYNTHES}', 'EN_BODEGA', 'MIXTA', '${CATALOGO_EVOS_MINI}', '${CONT_CASE_ID}'),
        ('${CAJA_2_ID}', 'CQ-EVOS-LARGE-001', 'EVOS Large Periprosthetic System', 'Sistema de placas grandes periprotésicas', '${EMPRESA_SYNTHES}', 'RESERVADA', 'IMPLANTES', NULL, NULL),
        ('${CAJA_3_ID}', 'CQ-STRYKER-INST-001', 'Stryker Instrument Set Basic', 'Kit instrumental básico Stryker', '${EMPRESA_STRYKER}', 'EN_ESTERILIZACION', 'INSTRUMENTAL', NULL, NULL),
        ('${CAJA_4_ID}', 'CQ-MEDARTIS-TRI-001', 'Medartis TriLock CMF Set', 'Sistema CMF TriLock completo', '${EMPRESA_MEDARTIS}', 'EN_PABELLON', 'MIXTA', NULL, NULL)
      ON CONFLICT DO NOTHING;
    `);

    // ─── 3. Contenido maestro items (catálogo esperado por caja) ──────
    await queryRunner.query(`
      INSERT INTO "contenido_maestro_items" ("id", "caja_id", "contenedor_id", "codigoFabricante", "descripcion", "tipo", "subtipo", "clasificacion", "posicionReferencia", "cantidadEsperada", "longitud", "diametro", "lateralidad", "grupoTamano")
      VALUES
        (uuid_generate_v4(), '${CAJA_1_ID}', '${CONT_CADDY_1_ID}', '7240-2406N', '2.0mm Cortex Screw 6mm', 'TORNILLO', 'Cortex Screw', 'DESECHABLE', 'A1', 4, 6.00, 2.00, NULL, 'CORTO'),
        (uuid_generate_v4(), '${CAJA_1_ID}', '${CONT_CADDY_1_ID}', '7240-2408N', '2.0mm Cortex Screw 8mm', 'TORNILLO', 'Cortex Screw', 'DESECHABLE', 'A2', 4, 8.00, 2.00, NULL, 'CORTO'),
        (uuid_generate_v4(), '${CAJA_1_ID}', '${CONT_CADDY_1_ID}', '7240-2410N', '2.0mm Cortex Screw 10mm', 'TORNILLO', 'Cortex Screw', 'DESECHABLE', 'A3', 4, 10.00, 2.00, NULL, 'MEDIO'),
        (uuid_generate_v4(), '${CAJA_1_ID}', '${CONT_CADDY_1_ID}', '7240-2412N', '2.0mm Cortex Screw 12mm', 'TORNILLO', 'Cortex Screw', 'DESECHABLE', 'A4', 3, 12.00, 2.00, NULL, 'MEDIO'),
        (uuid_generate_v4(), '${CAJA_1_ID}', '${CONT_MODULE_1_ID}', '7117-4973', '4-hole Flex Plate 2.0mm', 'PLACA', 'Flex Plate', 'DESECHABLE', 'B1', 2, NULL, NULL, 'DERECHA', NULL),
        (uuid_generate_v4(), '${CAJA_1_ID}', '${CONT_MODULE_1_ID}', '7117-4974', '4-hole Flex Plate 2.0mm Left', 'PLACA', 'Flex Plate', 'DESECHABLE', 'B2', 2, NULL, NULL, 'IZQUIERDA', NULL),
        (uuid_generate_v4(), '${CAJA_1_ID}', '${CONT_TRAY_1_ID}', '7119-0010', 'Screwdriver Blade 2.0mm', 'INSTRUMENTO', 'Screwdriver', 'REUTILIZABLE', 'C1', 1, NULL, NULL, NULL, NULL),
        (uuid_generate_v4(), '${CAJA_1_ID}', '${CONT_TRAY_1_ID}', '7119-0020', 'Drill Bit 1.5mm', 'INSTRUMENTO', 'Drill Bit', 'REUTILIZABLE', 'C2', 1, NULL, NULL, NULL, NULL)
      ON CONFLICT DO NOTHING;
    `);

    // ─── 4. Items quirúrgicos (instancias físicas) ────────────────────
    await queryRunner.query(`
      INSERT INTO "items_quirurgicos" ("id", "codigo", "nombre", "descripcion", "tipo", "lateralidad", "medida", "diametro", "imagenesReferencia", "clasificacion", "cantidadEsperada", "posicionEnCaddy", "estado", "cajaQuirurgicaId")
      VALUES
        (uuid_generate_v4(), '7240-2406N', '2.0mm Cortex Screw 6mm', 'Tornillo cortical 2.0mm x 6mm', 'TORNILLO', NULL, '6mm', 2.0, '[]', 'DESECHABLE', 4, 'A1', 'EN_CAJA', '${CAJA_1_ID}'),
        (uuid_generate_v4(), '7240-2408N', '2.0mm Cortex Screw 8mm', 'Tornillo cortical 2.0mm x 8mm', 'TORNILLO', NULL, '8mm', 2.0, '[]', 'DESECHABLE', 4, 'A2', 'EN_CAJA', '${CAJA_1_ID}'),
        (uuid_generate_v4(), '7240-2410N', '2.0mm Cortex Screw 10mm', 'Tornillo cortical 2.0mm x 10mm', 'TORNILLO', NULL, '10mm', 2.0, '[]', 'DESECHABLE', 4, 'A3', 'EN_CAJA', '${CAJA_1_ID}'),
        (uuid_generate_v4(), '7117-4973', '4-hole Flex Plate 2.0mm Right', 'Placa flexible 4 orificios derecha', 'PLACA', 'DERECHA', NULL, NULL, '[]', 'DESECHABLE', 2, 'B1', 'EN_CAJA', '${CAJA_1_ID}'),
        (uuid_generate_v4(), '7117-4974', '4-hole Flex Plate 2.0mm Left', 'Placa flexible 4 orificios izquierda', 'PLACA', 'IZQUIERDA', NULL, NULL, '[]', 'DESECHABLE', 2, 'B2', 'EN_CAJA', '${CAJA_1_ID}'),
        (uuid_generate_v4(), '7119-0010', 'Screwdriver Blade 2.0mm', 'Destornillador hoja 2.0mm', 'INSTRUMENTO', NULL, NULL, NULL, '[]', 'REUTILIZABLE', 1, 'C1', 'EN_CAJA', '${CAJA_1_ID}'),
        (uuid_generate_v4(), '7119-0020', 'Drill Bit 1.5mm', 'Broca 1.5mm', 'INSTRUMENTO', NULL, NULL, NULL, '[]', 'REUTILIZABLE', 1, 'C2', 'EN_CAJA', '${CAJA_1_ID}'),
        (uuid_generate_v4(), 'STR-IMP-001', 'Stryker Basic Retractor', 'Retractor básico Stryker', 'INSTRUMENTO', NULL, NULL, NULL, '[]', 'REUTILIZABLE', 1, NULL, 'EN_CAJA', '${CAJA_3_ID}')
      ON CONFLICT DO NOTHING;
    `);

    await queryRunner.commitTransaction();
    console.log('✅ Seed ejecutado exitosamente');
    console.log('   - 3 empresas (referenciadas por UUID)');
    console.log('   - 4 cajas quirúrgicas (EN_BODEGA, RESERVADA, EN_ESTERILIZACION, EN_PABELLON)');
    console.log('   - 4 contenedores jerárquicos (CASE → TRAY → MODULE → CADDY)');
    console.log('   - 8 items de contenido maestro');
    console.log('   - 8 items quirúrgicos físicos');
    console.log('   - 6 usuarios simulados por rol:');
    Object.entries(USERS).forEach(([rol, id]) => {
      console.log(`     ${rol}: ${id}`);
    });
  } catch (error) {
    await queryRunner.rollbackTransaction();
    console.error('❌ Error ejecutando seed:', error);
    throw error;
  } finally {
    await queryRunner.release();
    await dataSource.destroy();
  }
}

seed().catch((error) => {
  console.error(error);
  process.exit(1);
});
