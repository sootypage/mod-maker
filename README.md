# Mod Maker

A browser workspace for creating Minecraft Java Edition mods and Paper plugins. The version picker lists stable Java Edition releases. The bundled mods target 1.21.1. The Plugins starter covers the 1.17–1.21 release families using Paper. Other targets require free-form AI generation, and loader availability depends on the selected release.

## Run the website

Requires Node.js 24+ and Python 3 for ZIP export. Run `npm start` from the repository root and open port 3000. Set `PORT` to use a different port. There are no npm packages to install.

Starter mode creates a welcome-message project for any of the four platforms. Put the welcome text in quotes to customize it. The editor, project file checks, and ZIP export also work in starter mode.

For free-form generation and revisions, set `OPENAI_API_KEY` in the server environment and allow outbound HTTPS to `api.openai.com`. Restart the server after updating its environment. Set `OPENAI_MODEL` to override the default model, `gpt-5-mini`. The server sends the prompt and current project files to OpenAI for updates. Keep a key-enabled instance private or put it behind authentication and usage limits.

## Build a project

Export and extract the source ZIP. Use JDK 21 and Gradle 8.12, then run `gradle build` from the extracted directory. The JAR is in `build/libs/`. The exported README covers the install location.

The workspace can also compile and stream Gradle logs using **Build JAR**. Download the resulting JAR, then use **Rebuild JAR** after editing or generating an update. Downloads represent the exact source snapshot that was built.

The server requires Docker and a local Gradle builder image. A plain `gradle:8.12-jdk21` image can compile projects with no external dependencies. To prepare a dependency cache for Minecraft projects, run `node prepare-builder.mjs paper:1.21.1` and start the server with `MOD_MAKER_BUILD_IMAGE=mod-maker-builder:local npm start`. You can supply multiple targets such as `paper:1.21.1 fabric forge neoforge`; each must be a supported starter. The image preparation step needs HTTPS access to the selected project's dependency repositories. Use an image with the Gradle and JDK versions required by the project for other toolchains. A cache image can expose any files baked into it to build jobs, so only include trusted build tools and public dependencies.

Browser builds run offline in a short-lived container. Uncached dependencies require a refreshed image or a local Gradle build of the exported sources. Review generated source and build scripts before running them. The workspace uses the current browser's local storage for one project. Export a ZIP to keep a copy.
