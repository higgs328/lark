import { definePreset } from '@primeuix/themes'
import Aura from '@primeuix/themes/aura'

export const LarkPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#F1F5F2',
      100: '#DFE8E1',
      200: '#C1D2C4',
      300: '#9DB5A1',
      400: '#71866B',
      500: '#56745E',
      600: '#405A49',
      700: '#243D32',
      800: '#1C3027',
      900: '#14231C',
      950: '#0C1712',
    },
    colorScheme: {
      light: {
        primary: {
          color: '{primary.700}',
          contrastColor: '#FFFFFF',
          hoverColor: '{primary.600}',
          activeColor: '{primary.800}',
        },
      },
      dark: {
        primary: {
          color: '{primary.300}',
          contrastColor: '{primary.950}',
          hoverColor: '{primary.200}',
          activeColor: '{primary.100}',
        },
      },
    },
  },
})
