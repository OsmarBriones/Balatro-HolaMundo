-- Pure values for Hola Mundo: no access to SMODS, G or UI objects,
-- so every function here is unit-tested with busted.

local logic = {}

--- Banner style: big and impossible to miss.
logic.BANNER = {
  scale = 1.6, -- text scale (the game's menu buttons use about 0.5)
  offset_y = 0.3, -- distance from the top of the screen, in game units
  padding = 0.25,
}

--- Text shown when the localization entry is missing, so the banner never shows "ERROR".
logic.FALLBACK_TEXT = "Hola Mundo"

--- The text to show for a localized value.
-- @param localized string|nil what localize() returned
-- @return string
function logic.banner_text(localized)
  if type(localized) ~= "string" or localized == "" or localized == "ERROR" then
    return logic.FALLBACK_TEXT
  end
  return localized
end

return logic
