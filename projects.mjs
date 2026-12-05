export const platforms = {
  paper: 'Plugins',
  fabric: 'Fabric',
  neoforge: 'NeoForge',
  forge: 'Forge'
};

// Java Edition release IDs from the PrismarineJS minecraft-data protocol catalog.
export const defaultVersion = '1.21.1';
export const gameVersions = [
  '26.3', '26.2', '26.1.2', '26.1.1', '26.1', '1.21.11', '1.21.10', '1.21.9', '1.21.8',
  '1.21.7', '1.21.6', '1.21.5', '1.21.4', '1.21.3', '1.21.2', '1.21.1', '1.21', '1.20.6',
  '1.20.5', '1.20.4', '1.20.3', '1.20.2', '1.20.1', '1.20', '1.19.4', '1.19.3', '1.19.2',
  '1.19.1', '1.19', '1.18.2', '1.18.1', '1.18', '1.17.1', '1.17', '1.16.5', '1.16.4',
  '1.16.3', '1.16.2', '1.16.1', '1.16', '1.15.2', '1.15.1', '1.15', '1.14.4', '1.14.3',
  '1.14.2', '1.14.1', '1.14', '1.13.2', '1.13.1', '1.13', '1.12.2', '1.12.1', '1.12',
  '1.11.2', '1.11.1', '1.11', '1.10.2', '1.10.1', '1.10', '1.9.4', '1.9.3', '1.9.2',
  '1.9.1', '1.9', '1.8.9', '1.8.8', '1.8.7', '1.8.6', '1.8.5', '1.8.4', '1.8.3',
  '1.8.2', '1.8.1', '1.8', '1.7.10', '1.7.9', '1.7.8', '1.7.7', '1.7.6', '1.7.5',
  '1.7.4', '1.7.3', '1.7.2', '1.6.4', '1.6.2', '1.6.1', '1.5.2', '1.5.1', '1.5',
  '1.4.7', '1.4.6', '1.4.5', '1.4.4', '1.4.2', '1.3.2', '1.3.1', '1.2.5', '1.2.4',
  '1.2.3', '1.2.2', '1.2.1', '1.1', '1.0.0',
];

export function supportsStarter(platform, version) {
  return version === defaultVersion || (platform === 'paper' && /^1\.(17|18|19|20|21)(?:\.\d+)?$/.test(version));
}

const nameAsClass = (name) => {
  const title = name.match(/[a-z0-9]+/gi)?.map((word) => word[0].toUpperCase() + word.slice(1)).join('') || 'MyMod';
  return /^[0-9]/.test(title) ? 'Mod' + title : title;
};

export function starter(platform, name, existingMessage = 'Welcome to the server!', version = defaultVersion) {
  if (!supportsStarter(platform, version)) throw new Error('Starter mode does not include this platform and version. Connect AI to generate for this target.');
  const javaVersion = /^1\.(17)(?:\.|$)/.test(version) ? 16 :
    /^1\.(18|19)(?:\.|$)/.test(version) || /^1\.20(?:\.[1-4])?$/.test(version) ? 17 : 21;
  const apiVersion = Number(version.split('.')[1]) < 21 && javaVersion < 21 ? version.split('.').slice(0, 2).join('.') : version;
  const main = nameAsClass(name);
  const id = main.toLowerCase().slice(0, 48).padEnd(2, 'x');
  const pkg = 'dev.modmaker.generated.m' + id;
  const javaPath = 'src/main/java/' + pkg.replaceAll('.', '/') + '/' + main + '.java';
  const resource = 'src/main/resources/';
  const quoted = JSON.stringify(existingMessage);
  const title = JSON.stringify(name);
  const files = {};
  let build;
  let settings = "rootProject.name = '" + id + "'\n";
  if (platform === 'paper') {
    files[javaPath] = `package ${pkg};

import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.plugin.java.JavaPlugin;

public final class ${main} extends JavaPlugin implements Listener {

    @Override
    public void onEnable() {
        getServer().getPluginManager().registerEvents(this, this);
        getLogger().info("Welcome plugin enabled!");
    }

    @EventHandler
    public void onPlayerJoin(PlayerJoinEvent event) {
        event.getPlayer().sendMessage(${quoted});
    }
}
`;
    files[resource + 'plugin.yml'] = `name: ${main}
version: '1.0.0'
main: ${pkg}.${main}
api-version: '${apiVersion}'
description: Sends a welcome message when a player joins.
`;
    build = `plugins { id 'java' }
repositories {
    mavenCentral()
    maven { url = 'https://repo.papermc.io/repository/maven-public/' }
}
dependencies { compileOnly 'io.papermc.paper:paper-api:${version}-R0.1-SNAPSHOT' }
`;
  } else if (platform === 'fabric') {
    files[javaPath] = `package ${pkg};

import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.minecraft.text.Text;

public final class ${main} implements ModInitializer {
    @Override
    public void onInitialize() {
        ServerPlayConnectionEvents.JOIN.register((handler, sender, server) ->
            handler.player.sendMessage(Text.literal(${quoted}), false)
        );
    }
}
`;
    files[resource + 'fabric.mod.json'] = JSON.stringify({
      schemaVersion: 1, id, version: '1.0.0', name, environment: '*',
      entrypoints: { main: [pkg + '.' + main] },
      depends: { fabricloader: '>=0.16.14', minecraft: '1.21.1', java: '>=21', 'fabric-api': '*' }
    }, null, 2) + '\n';
    settings = "pluginManagement { repositories { maven { url = 'https://maven.fabricmc.net/' }; gradlePluginPortal() } }\n" + settings;
    build = `plugins { id 'fabric-loom' version '1.10.5' }
repositories { mavenCentral() }
dependencies {
    minecraft 'com.mojang:minecraft:1.21.1'
    mappings 'net.fabricmc:yarn:1.21.1+build.3:v2'
    modImplementation 'net.fabricmc:fabric-loader:0.16.14'
    modImplementation 'net.fabricmc.fabric-api:fabric-api:0.116.5+1.21.1'
}
`;
  } else {
    const neo = platform === 'neoforge';
    const namespace = neo ? 'net.neoforged' : 'net.minecraftforge';
    const bus = neo ? 'NeoForge' : 'MinecraftForge';
    const busPackage = neo ? 'neoforge.common' : 'common';
    const eventPackage = neo ? 'neoforge.event' : 'event';
    files[javaPath] = `package ${pkg};

import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import ${namespace}.${busPackage}.${bus};
import ${namespace}.${eventPackage}.entity.player.PlayerEvent;
import ${namespace}.fml.common.Mod;

@Mod("${id}")
public final class ${main} {
    public ${main}() {
        ${bus}.EVENT_BUS.addListener(this::onPlayerJoin);
    }

    private void onPlayerJoin(PlayerEvent.PlayerLoggedInEvent event) {
        if (event.getEntity() instanceof ServerPlayer player) {
            player.sendSystemMessage(Component.literal(${quoted}));
        }
    }
}
`;
    files[resource + 'META-INF/' + (neo ? 'neoforge.mods.toml' : 'mods.toml')] = `modLoader="javafml"
loaderVersion="${neo ? '[4,)' : '[52,)'}"
license="All Rights Reserved"

[[mods]]
modId="${id}"
version="1.0.0"
displayName=${title}
`;
    if (neo) {
      build = `plugins {
    id 'java'
    id 'net.neoforged.moddev' version '2.0.107'
}
neoForge { version = '21.1.172' }
`;
    } else {
      settings = "pluginManagement { repositories { gradlePluginPortal(); maven { url = 'https://maven.minecraftforge.net/' } } }\n" + settings;
      build = `plugins {
    id 'java'
    id 'net.minecraftforge.gradle' version '[6.0.24,6.2)'
}
minecraft {
    mappings channel: 'official', version: '1.21.1'
}
repositories {
    mavenCentral()
    maven { url = 'https://maven.minecraftforge.net/' }
}
dependencies { minecraft 'net.minecraftforge:forge:1.21.1-52.0.28' }
tasks.named('jar').configure { finalizedBy 'reobfJar' }
`;
    }
  }
  files['build.gradle'] = build + `\ngroup = 'dev.modmaker'
version = '1.0.0'
java { toolchain.languageVersion = JavaLanguageVersion.of(21) }
tasks.withType(JavaCompile).configureEach { options.release = ${javaVersion} }
tasks.withType(JavaCompile).configureEach { options.encoding = 'UTF-8' }
`;
  files['settings.gradle'] = settings;
  files['README.md'] = `# ${name}

${platform === 'paper' ? 'Paper plugin' : platforms[platform] + ' mod'} for Minecraft ${version}. Build with JDK 21 and Gradle 8.12.

Run \`gradle build\` from this directory. The JAR will be in \`build/libs/\`.
Copy it to the ${platform === 'paper' ? 'plugins' : 'mods'} directory of a compatible Minecraft installation. Fabric also requires Fabric API.
`;
  return files;
}
