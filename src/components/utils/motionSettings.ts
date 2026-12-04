export const motionSettings = {
  durations: {
    fast: 150,
    medium: 300,
    slow: 500,
    emphasis: 750,
  },
  easing: {
    standard: 'cubic-bezier(0.4, 0, 0.2, 1)',
    easeOut: 'cubic-bezier(0, 0, 0.2, 1)',
    easeInOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
  },
  delay: {
    stagger: 40,
    list: 100,
  },
  colors: {
    graphite: '#0A0A0A',
    ember: '#FF6B35',
    ivory: '#F5F0E1',
    metallic: '#B8B8B8',
  },
  getDuration: (type: 'fast' | 'medium' | 'slow' | 'emphasis') => motionSettings.durations[type],
  getEasing: (type: 'standard' | 'easeOut' | 'easeInOut') => motionSettings.easing[type],
  getDelay: (type: 'stagger' | 'list') => motionSettings.delay[type],
  getColor: (colorName: 'graphite' | 'ember' | 'ivory' | 'metallic') => motionSettings.colors[colorName],
};
