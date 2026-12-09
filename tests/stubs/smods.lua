-- Minimal fake of the Steamodded API for busted. It records registered objects
-- so specs can inspect their definitions and call loc_vars/calculate directly.
-- Extend it only with what a spec needs; it is not a game simulator.

local stub = { registered = {} }

local function register(kind)
  return function(def)
    stub.registered[kind] = stub.registered[kind] or {}
    stub.registered[kind][def.key] = def
    return def
  end
end

function stub.install()
  stub.registered = {}
  _G.SMODS = {
    current_mod = { id = "test_mod", path = "./" },
    Atlas = register("Atlas"),
    Joker = register("Joker"),
    Consumable = register("Consumable"),
    Enhancement = register("Enhancement"),
    Seal = register("Seal"),
    Edition = register("Edition"),
    Back = register("Back"),
    Blind = register("Blind"),
    Tag = register("Tag"),
    Voucher = register("Voucher"),
    Sound = register("Sound"),
    load_file = function(path)
      return loadfile(path)
    end,
  }
  _G.G = { GAME = {} }
  _G.sendDebugMessage = function() end
  _G.sendInfoMessage = function() end
  _G.sendErrorMessage = function() end
  return stub
end

--- A fake card whose ability.extra comes from the object's config.
function stub.card_for(def)
  local extra = {}
  for k, v in pairs((def.config or {}).extra or {}) do
    extra[k] = v
  end
  return { ability = { extra = extra } }
end

return stub
