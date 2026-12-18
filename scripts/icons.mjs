import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync } from 'node:fs'
import png2icons from 'png2icons'
const svg = readFileSync('public/aeris.svg', 'utf-8')
  .replace(/<svg[^>]*>/, '')
  .replace('</svg>', '')
const source =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs><linearGradient id="panel" x2="0" y2="1"><stop stop-color="#1a242b"/><stop offset="1" stop-color="#091216"/></linearGradient></defs><rect x="58" y="58" width="908" height="908" rx="205" fill="url(#panel)" stroke="#253639" stroke-width="5"/><g transform="translate(165,165) scale(17.35)">' +
  svg +
  '</g></svg>'
const png = new Resvg(source).render().asPng()
writeFileSync('desktop/app.png', png)
writeFileSync('desktop/app.icns', png2icons.createICNS(png, png2icons.BICUBIC, 0))
writeFileSync('desktop/app.ico', png2icons.createICO(png, png2icons.BICUBIC, 0, false, true))
