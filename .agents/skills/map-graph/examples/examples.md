# Map Graph Skill — Transformation Examples

## Example 1: Messy Study / Lecture Context -> Markdown MapGraph

**Input Context:**
> Today we covered Distributed Systems. CAP theorem says you pick 2 of Consistency, Availability, Partition Tolerance. Raft handles consensus via Leader Election and Log Replication. Also remember our API Gateway project uses Raft for config state, and PgBouncer pools Postgres connections (already done).

**Valid MapGraph Output:**
```markdown
# Distributed Systems & Architecture
## Core Theory !cyan @exam
- CAP Theorem :: Pick 2 of C, A, P under network partition
  - Consistency :: All nodes see latest write
  - Availability :: Every non-failing node responds
  - Partition Tolerance :: Survives dropped messages
- Raft Consensus [key] :: Leader Election & Log Replication -> API Gateway

## Applied Stack !violet @backend
- API Gateway :: Routes traffic & reads Raft config
- PostgreSQL Cluster :: Primary + Read Replicas
  - [x] Connection Pooling :: PgBouncer configured
```

---

## Example 2: Directory / Project Context -> ASCII Tree MapGraph

**Input Context:**
> Monorepo `acme-app` has `apps/web` (Next.js frontend, calls `packages/api-client`), `apps/admin`, `packages/ui`, `packages/api-client`, and `infra/docker-compose.yml`.

**Valid MapGraph Output:**
```text
acme-app/ (Monorepo Workspace)
├── apps/ !cyan
│   ├── web/                                   # Next.js frontend -> api-client
│   └── admin/                                 # Internal dashboard -> ui
├── packages/ !emerald
│   ├── ui/                                    # Shared design system
│   └── api-client/                            # Typed SDK -> web
└── infra/ !amber
    └── docker-compose.yml                     # Local Postgres & Redis
```

---

## Example 3: Fast Concept / Memorization Map -> Indented Universal DSL

**Valid MapGraph Output:**
```text
Clean Architecture [Memory Map] :: 4 concentric dependency rings
  01_Entities !cyan @core
    Domain Models :: Enterprise business rules
    Value Objects :: Immutable validated primitives
  02_Use_Cases !violet @app
    Interactors :: Application-specific workflows -> Domain Models
    Port Interfaces :: Input & output boundaries
  03_Adapters !emerald @io
    Controllers :: HTTP / CLI input mapping -> Interactors
    Gateways :: SQL / API repository implementations -> Port Interfaces
  04_Frameworks !amber @infra
    Database & Web :: Express, Postgres, external SDKs
```
