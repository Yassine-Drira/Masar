import { InputFormat } from '../types/graph';

export interface PresetExample {
  id: string;
  name: string;
  description: string;
  format: InputFormat;
  content: string;
}

export const WORKSPACE_TREE_TEMPLATE = `Workspace/ (Modular Root: 01..05)
├── 01_Engineering/
│   ├── 01_Active_Services/
│   │   ├── api-gateway/
│   │   ├── auth-service/
│   │   ├── billing-worker/
│   │   ├── core-engine/                       # Main repo
│   │   ├── core-engine-live/                  # Git worktree -> core-engine
│   │   ├── realtime-sync/
│   │   └── web-studio/
│   ├── 02_Data_&_Pipelines/
│   │   ├── warehouse-etl/
│   │   ├── schema.sql
│   │   └── docs/                              # Architecture & runbooks
│   ├── 03_Prototypes_&_Labs/
│   │   ├── graph-experiments/
│   │   ├── benchmark.cpp
│   │   └── cli-tools/
│   └── 04_Scripts_&_Infra/
│       ├── deploy.sh
│       └── docker-compose.yml
│
├── 02_Knowledge_&_Study/
│   ├── 01_Distributed_Systems/
│   │   ├── consensus-notes.md
│   │   ├── replication-lab/
│   │   └── exam-review.pdf
│   ├── 02_Capstone_Project/
│   │   ├── platform-core/                     # Main repo
│   │   ├── platform-pwa/                      # Git worktree -> platform-core
│   │   └── assets/                            # Diagrams & slides
│   └── 03_References/
│       ├── ملخص_الأنظمة_الموزعة.pdf
│       └── archive_v1.zip
│
├── 03_Design_&_Media/
│   ├── 01_Brand_Assets/
│   ├── 02_Screen_Captures/
│   └── 03_Presentations/
│
├── 04_Notes_&_Planning/
│   ├── vault/                                 # Obsidian Vault
│   ├── roadmap/
│   ├── scratchpad/                            # Prompts & drafts
│   └── cleanup.bat
│
└── 05_Tools_&_Runtimes/
    ├── dev-editors/
    ├── containers/
    └── browsers/`;

export const PRESETS: PresetExample[] = [
  {
    id: 'workspace-tree',
    name: 'Workspace ASCII Tree',
    description: 'Clean directory tree with cross-links, typed files, notes, and Unicode support',
    format: 'auto',
    content: WORKSPACE_TREE_TEMPLATE,
  },
  {
    id: 'obsidian-md',
    name: 'Obsidian / Notion Outline',
    description: 'Markdown headings, checklists, and [[WikiLinks]] parsed deterministically',
    format: 'auto',
    content: `# System Architecture & Study Vault
## Backend Services !cyan @backend
- API Gateway [core] :: Routes & rate limiting -> Auth Service
- Auth Service [security] :: JWT + OAuth2 PKCE
- PostgreSQL Cluster :: Primary + Read Replicas
  - [x] Connection Pooling (PgBouncer)
  - [ ] Partitioning by tenant_id

## Frontend & UX !violet @frontend
- Design System :: Tokens, Typography, Motion
- Interactive Canvas :: Pan, Zoom, Minimap [[API Gateway]]
- Offline Sync :: IndexedDB queue -> API Gateway

## Memorization & Exams !emerald @study
- Distributed Systems
  - CAP Theorem :: Consistency vs Availability under Partition
  - Raft Consensus :: Leader Election & Log Replication
- Algorithms & Graphs
  - Dijkstra & A* :: Shortest Path with Priority Queue
  - Topological Sort :: DAG dependency ordering [[API Gateway]]`,
  },
  {
    id: 'universal-indented',
    name: 'Universal Indented DSL',
    description: 'Clean 2-space indented syntax with !colors, @tags, [badges], # notes, and -> links',
    format: 'auto',
    content: `Product Launch Playbook [Q4] # Master deterministic roadmap
  01_Strategy !cyan @exec
    Market Positioning # Target power users & teams
    Pricing Tiers [SaaS] # Free / Pro / Enterprise
  02_Engineering !indigo @dev
    Core Parser # Deterministic AST builder -> Market Positioning
    Layout Engine # Mindmap, Radial, Hierarchy
    Export Pipeline # Obsidian Canvas, Mermaid, SVG
  03_Growth !rose @marketing
    Launch Video # 90s interactive demo -> Export Pipeline
    Community Beta [500 users] # Collect recall feedback
  04_Operations !amber @ops
    Monitoring & SLA # 99.95% uptime target
    Security Audit [done] # Zero-trust credentials`,
  },
];
