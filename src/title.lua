-- The title screen banner. Returns a function that receives the logic module.

return function(logic)
  local title = {}

  --- UI definition of the banner around an already built text object.
  function title.definition(text_object)
    return {
      n = G.UIT.ROOT,
      config = { align = "cm", colour = G.C.CLEAR },
      nodes = {
        {
          n = G.UIT.R,
          config = { align = "cm", padding = logic.BANNER.padding, r = 0.1, colour = G.C.RED, emboss = 0.1 },
          nodes = { { n = G.UIT.O, config = { object = text_object } } },
        },
      },
    }
  end

  --- Shows the banner (replacing a previous one) and returns its UIBox.
  function title.show(text)
    title.hide()
    local text_object = DynaText({
      string = { logic.banner_text(text) },
      colours = { G.C.WHITE },
      shadow = true,
      float = true,
      bump = true,
      rotate = true,
      scale = logic.BANNER.scale,
      spacing = 1,
      pop_in = 0.4,
      silent = true,
    })
    title.box = UIBox({
      definition = title.definition(text_object),
      config = { align = "tm", offset = { x = 0, y = logic.BANNER.offset_y }, major = G.ROOM_ATTACH, bond = "Weak" },
    })
    return title.box
  end

  --- Removes the banner if it is still on screen (leaving the menu already removes it with the stage).
  function title.hide()
    if title.box and not title.box.REMOVED then
      title.box:remove()
    end
    title.box = nil
  end

  --- Wraps game_class.main_menu so the banner appears every time the title screen is built.
  function title.hook(game_class, get_text)
    local original = game_class.main_menu
    game_class.main_menu = function(self, ...)
      local result = original(self, ...)
      title.show(get_text())
      return result
    end
  end

  return title
end
