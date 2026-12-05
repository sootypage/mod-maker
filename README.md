# Mod Maker

A browser workspace for creating Minecraft Java Edition mods and Paper plugins. It targets Minecraft 1.21.1 for Paper, Fabric, NeoForge, and Forge.

## Run the website

Requires Node.js 24+ and Python 3 for ZIP export. Run `npm start` from the repository root and open port 3000. Set `PORT` to use a different port. There are no npm packages to install.

Starter mode creates a welcome-message project for any of the four platforms. Put the welcome text in quotes to customize it. The editor, project file checks, and ZIP export also work in starter mode.

For free-form generation and revisions, set `OPENAI_API_KEY` in the server environment and allow outbound HTTPS to `api.openai.com`. Restart the server after updating its environment. Set `OPENAI_MODEL` to override the default model, `gpt-5-mini`. The server sends the prompt and current project files to OpenAI for updates. Keep a key-enabled instance private or put it behind authentication and usage limits.

## Build a project

Export and extract the source ZIP. Use JDK 21 and Gradle 8.12, then run `gradle build` from the extracted directory. The JAR is in `build/libs/`. The exported README covers the install location.

The browser's build log reports source generation and file checks. Gradle compiles the project locally. Review generated source and build scripts before running them. The workspace uses the current browser's local storage for one project. Export a ZIP to keep a copy.
