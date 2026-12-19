import { api, colors, paint, vector } from './render.ts'

const portrait = document.querySelector<HTMLElement>('.portrait')!
const submit = document.querySelector('button')!
const errorText = document.querySelector('p')!
paint(portrait, colors({ theme: 0 }))
portrait.append(vector('jev'))
document.querySelector('form')!.onsubmit = async (e) => {
  e.preventDefault()
  submit.disabled = true
  try {
    await api('login', { password: document.querySelector<HTMLInputElement>('#password')!.value })
    location.replace('/admin')
  } catch (error) {
    errorText.hidden = false
    errorText.textContent = error instanceof Error ? error.message : 'Login failed.'
    submit.disabled = false
  }
}
