import assert from "node:assert/strict"
import { test } from "node:test"
import { plainText } from "./plain-text.ts"

test("plainText keeps structure and decodes entities", () => {
  assert.equal(
    plainText(
      "<p>One&nbsp;two</p><ul><li>First</li><li>Second</li></ul><br/>&quot;Hi&quot; &amp; &#65;"
    ),
    'One two\n- First\n- Second\n"Hi" & A'
  )
})
