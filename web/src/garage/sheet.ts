// Where everything lies on the one picture that all interiors share (tools/cabin.py paints it): x, y, width, height in pixels.
export const SHEET_SIZE = [2048, 1024];
export const SHEET: Record<string, number[]> = {
  "seat sedan": [0, 0, 256, 512], "seat sports": [256, 0, 256, 512], "seat muscle": [256, 0, 256, 512], "seat buggy": [256, 0, 256, 512], "seat proto": [256, 0, 256, 512], "seat rally": [256, 0, 256, 512], "seat hatch": [512, 0, 256, 512], "seat van": [512, 0, 256, 512], "seat suv": [768, 0, 256, 512], "seat pickup": [768, 0, 256, 512], "seat towtruck": [768, 0, 256, 512], "seat limo": [768, 0, 256, 512], "seat truck": [1024, 0, 256, 512], "seat bus": [1024, 0, 256, 512], "seat firetruck": [1024, 0, 256, 512],
  "hub": [1280, 0, 256, 256], "visor": [1536, 0, 256, 128], "bunk": [1536, 128, 256, 128], "console": [1792, 0, 128, 256], "mat": [1920, 0, 128, 128], "pedal": [1920, 128, 128, 128],
  "door": [1280, 256, 768, 256], "dash": [0, 512, 1536, 320], "dials": [1536, 512, 512, 192], "dials truck": [1536, 704, 512, 192], "rim": [0, 840, 1536, 40],
  "plain sedan": [0, 888, 128, 128], "plain sports": [128, 888, 128, 128], "plain muscle": [128, 888, 128, 128], "plain buggy": [128, 888, 128, 128], "plain proto": [128, 888, 128, 128], "plain rally": [128, 888, 128, 128], "plain hatch": [256, 888, 128, 128], "plain van": [256, 888, 128, 128], "plain suv": [384, 888, 128, 128], "plain pickup": [384, 888, 128, 128], "plain towtruck": [384, 888, 128, 128], "plain limo": [384, 888, 128, 128], "plain truck": [512, 888, 128, 128], "plain bus": [512, 888, 128, 128], "plain firetruck": [512, 888, 128, 128],
  "plastic": [640, 888, 128, 128], "soft": [768, 888, 128, 128], "metal": [896, 888, 128, 128],
  "screen": [1036, 904, 288, 112], "dials limo": [1336, 904, 299, 112]
};
