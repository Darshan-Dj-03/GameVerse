import face01 from '../../assets/montage/face-01.webp';
import face02 from '../../assets/montage/face-02.webp';
import face03 from '../../assets/montage/face-03.webp';
import face04 from '../../assets/montage/face-04.webp';
import face05 from '../../assets/montage/face-05.webp';
import face06 from '../../assets/montage/face-06.webp';
import face07 from '../../assets/montage/face-07.webp';
import face08 from '../../assets/montage/face-08.webp';
import face09 from '../../assets/montage/face-09.webp';
import face10 from '../../assets/montage/face-10.webp';
import face11 from '../../assets/montage/face-11.webp';
import face12 from '../../assets/montage/face-12.webp';
import face13 from '../../assets/montage/face-13.webp';

export const portraits = Array.from({ length: 13 }, (_, index) => ({
  id: `face-${String(index + 1).padStart(2, '0')}`,
  src: [face01, face02, face03, face04, face05, face06, face07, face08, face09, face10, face11, face12, face13][index],
}));
export const portraitById = Object.fromEntries(portraits.map(portrait => [portrait.id, portrait.src]));
export function preloadPortraits() {
  return Promise.all(portraits.map(({ src }) => new Promise(resolve => {
    const image = new Image(); image.onload = () => resolve(true); image.onerror = () => resolve(false); image.src = src;
  })));
}
