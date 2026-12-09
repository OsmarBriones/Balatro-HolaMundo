local stub = require("tests.stubs.smods")

describe("title banner", function()
  local title, logic, created

  before_each(function()
    stub.install()
    created = {}
    _G.G.UIT = { ROOT = "ROOT", R = "R", O = "O" }
    _G.G.C = { CLEAR = "clear", RED = "red", WHITE = "white" }
    _G.G.ROOM_ATTACH = "room"
    _G.DynaText = function(args)
      return { kind = "DynaText", args = args }
    end
    _G.UIBox = function(args)
      local box = { args = args }
      function box:remove()
        self.REMOVED = true
      end
      table.insert(created, box)
      return box
    end
    logic = dofile("src/logic.lua")
    title = dofile("src/title.lua")(logic)
  end)

  after_each(function()
    _G.DynaText, _G.UIBox = nil, nil
  end)

  it("shows the text big, at the top of the screen", function()
    local box = title.show("¡Hola Mundo!")
    local text = box.args.definition.nodes[1].nodes[1].config.object
    assert.are.same({ "¡Hola Mundo!" }, text.args.string)
    assert.are.equal(logic.BANNER.scale, text.args.scale)
    assert.are.equal("tm", box.args.config.align)
    assert.are.equal("room", box.args.config.major)
  end)

  it("replaces the previous banner instead of stacking", function()
    title.show("a")
    title.show("b")
    assert.are.equal(2, #created)
    assert.is_true(created[1].REMOVED)
    assert.is_nil(created[2].REMOVED)
  end)

  it("appears after the original main menu is built", function()
    local calls = {}
    local game = {
      main_menu = function(self, change_context)
        table.insert(calls, change_context)
        return "menu"
      end,
    }
    title.hook(game, function()
      return "¡Hola Mundo!"
    end)
    assert.are.equal("menu", game:main_menu("splash"))
    assert.are.same({ "splash" }, calls)
    assert.are.equal(1, #created)
  end)
end)
