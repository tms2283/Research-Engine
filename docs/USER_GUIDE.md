# Research Workbench 2.0 - Comprehensive User Guide

## Introduction
The **Research Workbench** is a local-first, knowledge synthesis platform powered by the **Schmoco Research Engine**. It is designed for deep researchers, analysts, and students who need to manage large volumes of information, discover high-signal sources, and generate evidence-grounded insights without sacrificing data privacy.

### Core Philosophy
- **Local-First**: Your research data, notes, and projects stay on your machine.
- **Evidence-Grounded**: Every claim and artifact is linked back to primary sources with verifiable citations.
- **Provider Agnostic**: Use your own API keys for LLMs, search engines, and embedding models.
- **Modular Workflow**: From discovery to reading, synthesizing, and exporting.

---

## 1. Getting Started

### Installation & Launch
1. Ensure you have the project files and dependencies installed.
2. **Run `start.bat`** (Windows) or use the command `npm run start` to launch the application.
3. Open your browser to the local URL (typically `http://localhost:5173`).

### Creating Your First Project
On the welcome screen, you can see your existing projects or create a new one.
1. Click **"Create Your First Project"** or the **"+"** icon in the header.
2. Enter a descriptive name for your research area.
3. Click the project card to enter the workspace.

---

## 2. Navigation & Layout
The interface is divided into several specialized **Surfaces**, accessible via the top navigation bar:

- **Notebook**: Your primary workspace for discovery and chatting with sources.
- **Reader**: A specialized view for reading ingested documents (PDFs, Web pages, etc.).
- **Graph**: A visual knowledge map showing connections between sources and claims.
- **Outputs**: A library of all generated reports, summaries, and exported artifacts.
- **Evidence**: A dedicated panel for reviewing claims and their support status across sources.
- **Agents**: Interface for running autonomous research tasks.
- **Learning**: Study-oriented tools like flashcards, quizzes, and study guides.
- **Canvas**: A flexible visual workbench for organizing knowledge elements.
- **Settings**: Configuration for project rules, data egress, and API providers.

---

## 3. Project Management

### Project Settings
In the **Settings** surface, you can fine-tune how the Research Engine behaves for the active project:

- **Depth Mode**: Choose the complexity of explanations (e.g., *Student, Expert, Socratic, Executive*).
- **Autonomy Level**: Control how much the AI acts on its own (*Assistive, Guided, Autonomous, Full*).
- **Egress Mode**: Safety controls for data privacy:
  - `local_only`: No data leaves your machine (requires local models). This is the default.
  - `allow_configured_providers`: Sends data only to configured providers, and only when that call is approved. Each call keeps a decision record.

### Import & Export
- **Project Bundles**: Export your entire project (sources, notes, artifacts) as a single portable bundle for backup or sharing.
- **Obsidian Export**: Synchronize your research directly into an Obsidian vault, maintaining links and metadata.

---

## 4. Source Discovery & Ingestion

### Quick Discover (Left Rail)
Use the search bar in the left rail to quickly find sources from the web or academic databases. Select the results you want and click **"Ingest Selected"** to pull them into your project.

### Ingestion Methods
The engine supports a wide range of source types:
- **PDFs**: Full text extraction and layout preservation.
- **Web Pages**: Cleaned, reader-mode style extraction.
- **Markdown/Text**: Import your existing notes or raw data.
- **Academic Sources**: Direct integration with research databases.

### Quality Source Registry
Manage a list of "Quality Sources" (trusted domains or APIs) to prioritize high-signal information during discovery.

---

## 5. Research Tools

### The Reader
When you select a source, it opens in the **Reader**.
- **Selections**: Highlight text to capture it as a "Selection."
- **Selection Actions**:
  - **Explain**: Get a deep explanation based on your depth mode (*Child, Student, Practitioner, Expert, Socratic, Analogy, Executive*).
  - **Evidence**: Identify claims and verify them against the project's knowledge base.
  - **Note**: Attach a personal note to the specific text span.

### Source Chat (Notebook)
In the **Notebook**, you can ask questions grounded in your project's ingested sources.
- **Chat Styles**: Tailor the response style to your needs:
  - `Analyst`: Professional, structured, and data-driven.
  - `Learning Guide`: Focused on educational clarity.
  - `Podcast`: Narrative and conversational.
  - `Study Guide`: Summarized for retention.
- **Grounding Score**: The interface shows how much of the response is supported by your sources.
- **Citations**: Hover over citations to see the exact passage in the original document.

### Artifact & Visual Specs
Beyond text reports, the engine can generate specialized **Visual Specifications**:
- **Source Coverage Map**: See which parts of your research are well-supported and where gaps remain.
- **Concept Map**: A visual graph of entities and how they relate across documents.
- **Claim-Evidence Matrix**: A tabular view showing exactly which sources support or refute each claim.
- **Source Timeline**: Chronological organization of events mentioned across all sources.
- **Learning Path**: A structured sequence of concepts to master a topic.

---

## 6. Advanced Features

### Autonomous Agents
Agents use specialized **Roles** to execute multi-step plans:
- **Scout**: Discovers and filters new sources.
- **Skeptic**: Actively looks for conflicting evidence and weak claims.
- **Synthesizer**: Combines information from multiple sources into a coherent whole.
- **Visualizer**: Transforms data into the visual specs mentioned above.
- **Budget Controls**: Set limits on steps and API calls.
- **Approval Gates**: Require human approval before the agent takes external actions.

### Locator Watchlists
Automate your monitoring. Set up a "Watchlist" with specific search queries, and the engine will periodically check for new sources and notify you when they appear.

### Audio Overviews
Generate **Podcast-style audio overviews** or scripts from your sources. Choose your tone (e.g., *conversational*) and duration, and the engine will create a synthesized audio briefing.

---

## 7. Evidence & Knowledge Graph

### Evidence Surface
Review all "Claims" extracted from your research. You can manually or automatically verify the **Support Status**:
- `Supported`: Strong proof in the sources.
- `Weak`: Tentative or indirect support.
- `Unsupported`: No proof found.
- `Conflicting`: Sources contradict each other on this point.

### Knowledge Graph
Visualize your research as a network. Nodes represent sources, claims, or concepts, and edges show how they relate (e.g., "Source A supports Claim B"). Use the graph to identify clusters of information or missing links in your research.

---

## 8. Data Security & Privacy

### Egress Controls
The Research Engine is built with a **Local-First** priority. Data only leaves your machine when necessary and authorized:
- **Egress Gates**: Every time source text is sent to a remote provider (like OpenAI or Anthropic), the engine evaluates an "Egress Decision" based on your project settings.
- **Provider Transparency**: In Settings, you can see exactly which destination hosts your data is sent to for each configured provider.

### Safe Fetching
When ingesting web content, the engine uses a hardened fetch wrapper:
- Only `http` and `https` protocols are allowed.
- Internal network addresses and metadata services are blocked to prevent Server-Side Request Forgery (SSRF).
- Timeouts and content-length limits are strictly enforced for your protection.

### Secret Handling
- **API Keys**: Stored in your local `.env` file. They are never included in project exports or bundles.
- **Redaction**: Logs and error messages are designed to redact sensitive information and API key patterns.

---

## 9. Advanced Integration

### OmniDL & External Locators
For security researchers and advanced analysts, the engine exposes a **Locator API** (`/api/search/locate`). 
- **The Locator**: Identifies where specific information (like firmware, advisories, or datasets) is likely located without downloading it.
- **Handler Recommendations**: The locator suggests the best tool for the job, such as `local_ingest` for simple web pages or `omni_dl` for large, complex binary artifacts.

### Maintenance & CLI Tools
Advanced users can use the following commands from the terminal:
- `npm run data:backup`: Create a timestamped backup of your entire research database.
- `npm run data:restore`: Restore from a previous backup.
- `npm run data:prune-raw`: Safely delete cached raw ingestion data to reclaim disk space.

---

## Troubleshooting
- **Ingestion Failure**: Check if the URL is accessible or if the PDF is password-protected.
- **No Search Results**: Verify your API keys for search providers (e.g., Google Search Console, Serper) in `.env`.
- **Model Timeouts**: Large sources or complex artifact generation may take time. Ensure your API limits are sufficient.
- **Port Conflicts**: If the app won't start, ensure port `5173` (web) and `3000` (API) are not in use by other applications.

---
*Generated by Schmoco Research Engine v2.0.0 Documentation System.*
