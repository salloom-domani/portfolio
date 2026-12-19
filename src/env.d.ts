/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    authorized?: boolean
    published?: import('../public/types.ts').Scene
  }
}
