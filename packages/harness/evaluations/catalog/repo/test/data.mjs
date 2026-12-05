export const assets = [
  { id: 'e', title: 'Mar imagen', type: 'image', createdAt: '2026-01-03T00:00:00.000Z' },
  { id: 'c', title: 'Café ambiente', type: 'audio', createdAt: '2026-01-02T00:00:00.000Z' },
  { id: 'b', title: 'Mar noche', type: 'video', createdAt: '2026-01-03T00:00:00.000Z' },
  { id: 'a', title: 'Mar azul', type: 'video', createdAt: '2026-01-03T00:00:00.000Z' },
  { id: 'd', title: 'Ciudad', type: 'audio', createdAt: '2026-01-01T00:00:00.000Z' },
];

export const errorCode = (code, status) => error => error.code === code && error.status === status;
