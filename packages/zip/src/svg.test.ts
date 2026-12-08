import { describe, expect, it } from "vitest";
import { checkSvg } from "./svg";

describe("checkSvg", () => {
  it("accepts a plain icon", () => {
    expect(
      checkSvg(
        '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1v1z"/><use href="#a"/></svg>',
      ),
    ).toBeNull();
  });

  it.each([
    "<svg><script>alert(1)</script></svg>",
    '<svg onload="alert(1)"></svg>',
    '<svg><a href="javascript:alert(1)"><text>x</text></a></svg>',
    "<svg><foreignObject><div/></foreignObject></svg>",
    '<svg><set attributeName="href" to="x"/></svg>',
    '<svg><image href="https://evil.com/x.png"/></svg>',
    '<svg><image xlink:href="data:image/svg+xml;base64,AA"/></svg>',
    '<!DOCTYPE svg [<!ENTITY x "y">]><svg/>',
    "<svg><style>@import url(x.css)</style></svg>",
  ])("rejects %s", (svg) => {
    expect(checkSvg(svg)).not.toBeNull();
  });
});
