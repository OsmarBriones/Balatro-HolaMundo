-- Entry point for Hola Mundo. Adds a "Hola Mundo" banner to the title screen.
-- The banner itself is built in src/title.lua; pure values live in src/logic.lua.

local mod = SMODS.current_mod

local function load(path)
  local chunk, err = SMODS.load_file(path)
  if not chunk then
    sendErrorMessage("Failed to load " .. path .. ": " .. tostring(err), mod.id)
    return nil
  end
  return chunk()
end

local logic = load("src/logic.lua")
local title = load("src/title.lua")(logic)

-- No SMODS object can draw on the title screen, so wrap Game:main_menu (no Lovely patch needed).
title.hook(Game, function()
  return localize("hola_greeting")
end)
