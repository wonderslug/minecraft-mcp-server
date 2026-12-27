# Minecraft MCP Server

<a href="https://github.com/yuniko-software/minecraft-mcp-server/actions">
  <img alt="CI" src="https://github.com/yuniko-software/minecraft-mcp-server/actions/workflows/build.yml/badge.svg">
</a>
<a href="https://github.com/yuniko-software">
  <img alt="Contribution Welcome" src="https://img.shields.io/badge/Contribution-Welcome-blue">
</a>
<a href="https://github.com/yuniko-software/minecraft-mcp-server/releases/latest">
  <img alt="Latest Release" src="https://img.shields.io/github/v/release/yuniko-software/minecraft-mcp-server?label=Latest%20Release">
</a>

<img width="2063" height="757" alt="image" src="https://github.com/user-attachments/assets/3f0f0438-f079-4226-90bd-87b9e1311d19" />

___

> [!IMPORTANT]
> Currently supports Minecraft version 26.1. Newer versions may not work with this MCP server, but we will add support as soon as possible.

https://github.com/user-attachments/assets/6f17f329-3991-4bc7-badd-7cde9aacb92f

A Minecraft bot powered by large language models and [Mineflayer API](https://github.com/PrismarineJS/mineflayer). This bot uses the [Model Context Protocol](https://github.com/modelcontextprotocol) (MCP) to enable Claude and other supported models to control a Minecraft character.

<a href="https://glama.ai/mcp/servers/@yuniko-software/minecraft-mcp-server">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/@yuniko-software/minecraft-mcp-server/badge" alt="mcp-minecraft MCP server" />
</a>

## Prerequisites

- Git
- Node.js (>= 20.10.0)
- A running Minecraft game (the setup below was tested with Minecraft 1.21.8 Java Edition included in Microsoft Game Pass)
- An MCP-compatible client. Claude Desktop will be used as an example, but other MCP clients are also supported

## Getting started

This bot is designed to be used with Claude Desktop through the Model Context Protocol (MCP).

### Run Minecraft

Create a singleplayer world and open it to LAN (`ESC -> Open to LAN`). Bot will try to connect using port `25565` and hostname `localhost`. These parameters could be configured in `claude_desktop_config.json` on a next step. 

### MCP Configuration

Make sure that [Claude Desktop](https://claude.ai/download) is installed. Open `File -> Settings -> Developer -> Edit Config`. It should open installation directory. Find file with a name `claude_desktop_config.json` and insert the following code:

```json
{
  "mcpServers": {
    "minecraft": {
      "command": "npx",
      "args": [
        "-y",
        "github:yuniko-software/minecraft-mcp-server",
        "--host",
        "localhost",
        "--port",
        "25565",
        "--username",
        "ClaudeBot"
      ]
    }
  }
}
```

Double-check that right `--port` and `--host` parameters were used. Make sure to completely reboot the Claude Desktop application (should be closed in OS tray). 

### Microsoft account authentication

By default the bot joins in offline mode. Servers with `online-mode=true` need a Microsoft account that owns Minecraft: Java Edition. Add `--auth microsoft` and set `--username` to the account email.

Sign in once from a terminal, as the same OS user that will run the MCP server:

```bash
node /path/to/minecraft-mcp-server/dist/main.js --host <host> --port 25565 --username <account-email> --auth microsoft
```

The bot logs a URL and a short code to stderr. Open the URL on any device, enter the code, wait for `Bot spawned in world`, then stop the process with `Ctrl+C`. Later runs with the same `--username` reuse the cached tokens. If they can no longer be refreshed, a new code is logged.

You can also sign in through your AI client. While a sign-in is pending, every tool returns the link and code for the agent to show you, so asking it to "connect to Minecraft" is enough. The code then appears in that chat, so don't do this in a chat other people can read.

Tokens are cached in `~/.minecraft/nmp-cache` on Linux (`~/Library/Application Support/minecraft/nmp-cache` on macOS, `%APPDATA%\.minecraft\nmp-cache` on Windows). Anyone who can read these files can use the account, so keep them private: run `chmod 700 ~/.minecraft/nmp-cache`, and never commit or share them.

### Giving the bot instructions in-game

Add `--prompt-users <player>` (comma-separated for several) to let those players instruct the bot from inside Minecraft. Names must match exactly. Then tell your AI client something like "keep taking prompts from the game until I say stop".

- Whisper: `/msg <bot-name> follow me`
- Public chat, starting with the bot's name: `<bot-name> follow me`

The players in `--prompt-users` are the primary users. They can let others instruct the bot too, by telling it in-game:

- `/msg <bot-name> follow Foo's commands`
- `/msg <bot-name> stop following Foo's commands`

The player must be online to be added, can't add or remove anyone, and is forgotten when the MCP server restarts.

Messages are kept while the bot is busy, but they are only acted on while the AI client keeps calling `wait-for-prompt`. The option is off by default. These players can instruct your AI client, including any other tools it has, so only allow people you trust. On offline-mode servers anyone can join under any name, so don't use it there. Needs Minecraft 1.19.1 or newer.

## Running

Make sure Minecraft game is running and the world is opened to LAN. Then start Claude Desktop application and the bot should join the game. 

**It could take some time for Claude Desktop to boot the MCP server**. The marker that the server has booted successfully:

<img width="885" height="670" alt="image" src="https://github.com/user-attachments/assets/ccbb42f8-6544-462c-8ac1-8af13ddfcddd" />

You can give bot any commands through any active Claude Desktop chat. You can also upload images of buildings and ask bot to build them 😁

Don't forget to mention that bot should do something in Minecraft in your prompt. Because saying this is a trigger to run MCP server. It will ask for your permissions.

Using Claude Sonnet could give you some interesting results. The bot-agent would be really smart 🫡

Example usage: [shared Claude chat](https://claude.ai/share/535d5f69-f102-4cdb-9801-f74ea5709c0b)

## Available Commands

Once connected to a Minecraft server, Claude can use these commands:

### Connection
- `disconnect` - Leave the server and stay off it until `connect` is used
- `connect` - Join the server or check the connection. Returns the Microsoft sign-in link and code when needed

### Movement
- `get-position` - Get the current position of the bot
- `move-to-position` - Move to specific coordinates
- `look-at` - Make the bot look at specific coordinates
- `jump` - Make the bot jump
- `move-in-direction` - Move in a specific direction for a duration
- `follow-player` - Keep following a player
- `stop-following` - Stop following a player

### Flight
- `fly-to` - Make the bot fly directly to specific coordinates

### Inventory
- `list-inventory` - List all items in the bot's inventory
- `find-item` - Find a specific item in inventory
- `equip-item` - Equip a specific item
- `eat` - Eat food from the inventory
- `drop-item` - Drop items, or hand them to a player

### Block Interaction
- `place-block` - Place a block at specified coordinates
- `dig-block` - Dig a block at specified coordinates
- `get-block-info` - Get information about a block
- `find-blocks` - Find one or more nearby blocks of a specific type
- `use-block` - Open doors, press buttons and flip levers
- `sleep` - Sleep in the nearest bed

### Furnace
- `smelt-item` - Smelt items using a furnace-like block

### Containers
- `open-container` - List, deposit or withdraw items in a chest, barrel or similar block

### Fishing
- `fish` - Catch a fish in nearby water

### Entity Interaction
- `find-entity` - Find the nearest entity of a specific type
- `attack-entity` - Chase and attack a mob by exact name, or a player by exact username
- `collect-items` - Pick up dropped items nearby
- `list-entities` - List everything nearby
- `use-entity` - Feed or shear animals, or board a boat
- `dismount` - Get off a boat, minecart or animal
- `trade` - List and accept villager trades

### Communication
- `send-chat` - Send a chat message in-game
- `send-whisper` - Send a private message to a player
- `wait-for-prompt` - Wait for instructions from players listed in `--prompt-users`
- `read-chat` - Get recent chat messages from players

### Game State
- `detect-gamemode` - Detect the gamemode on game
- `get-status` - Get health, food, held item, time of day and weather

## Contributing

Feel free to submit pull requests or open issues for improvements. All refactoring commits, functional and test contributions, issues and discussion are greatly appreciated!

To get started with contributing, please see [CONTRIBUTING.md](CONTRIBUTING.md).

---

⭐ If you find this project useful, please consider giving it a star on GitHub! ⭐

Your support helps make this project more visible to other people who might benefit from it.
