local logic = dofile("src/logic.lua")

describe("banner_text", function()
  it("uses the localized text", function()
    assert.are.equal("¡Hola Mundo!", logic.banner_text("¡Hola Mundo!"))
  end)

  it("falls back when localization is missing", function()
    assert.are.equal(logic.FALLBACK_TEXT, logic.banner_text(nil))
    assert.are.equal(logic.FALLBACK_TEXT, logic.banner_text(""))
    assert.are.equal(logic.FALLBACK_TEXT, logic.banner_text("ERROR"))
  end)
end)

describe("BANNER", function()
  it("is bigger than the menu buttons", function()
    assert.is_true(logic.BANNER.scale > 1)
  end)
end)
