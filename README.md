# Control Existencias Logístico

Sistema de trazabilidad completa para cajas quirúrgicas de instrumental e implantes.

## Estructura del Monorepo

```
packages/
├── api/              # Backend NestJS - API REST
├── mobile/           # App móvil React Native
├── ia-service/       # Servicio IA (Python/FastAPI + YOLOv8)
├── shared/           # Tipos y utilidades compartidas (TypeScript)
└── web-dashboard/    # Dashboard web (Next.js)
```

## Requisitos

- Node.js >= 20.0.0
- Python >= 3.11 (para ia-service)
- PostgreSQL
- RabbitMQ

## Instalación

```bash
npm install
```

## Scripts

| Comando | Descripción |
|---------|-------------|
| `npm run build` | Build de todos los packages |
| `npm run dev` | Desarrollo con hot-reload |
| `npm run lint` | Linting con ESLint |
| `npm run format` | Formateo con Prettier |
| `npm run test` | Ejecutar tests |
| `npm run clean` | Limpiar artefactos de build |

## Tecnologías

- **Monorepo**: Turborepo
- **Backend**: NestJS + TypeScript
- **Mobile**: React Native + TypeScript
- **IA**: Python + FastAPI + YOLOv8
- **Dashboard**: Next.js + React
- **BD**: PostgreSQL
- **Colas**: RabbitMQ
