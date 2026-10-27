const POSTCODE_SCRIPT_URL = 'https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
const POSTCODE_LOAD_TIMEOUT_MS = 15_000;

export type PostcodeResult = {
  zonecode: string;
  userSelectedType: 'R' | 'J';
  roadAddress: string;
  jibunAddress: string;
  address: string;
  bname: string;
  buildingName: string;
  apartment: string;
};
export type SelectedAddress = { postalCode: string; address: string };
type PostcodeConstructor = new (options: {
  oncomplete: (data: PostcodeResult) => void;
  width: string;
  height: string;
  minWidth: number;
  theme: {
    bgColor: string;
    searchBgColor: string;
    contentBgColor: string;
    pageBgColor: string;
    textColor: string;
    queryTextColor: string;
    postcodeTextColor: string;
    emphTextColor: string;
    outlineColor: string;
  };
}) => { embed: (container: HTMLElement) => void };

function postcodeConstructor() {
  const sdkWindow = window as Window & {
    kakao?: { Postcode?: PostcodeConstructor };
    daum?: { Postcode?: PostcodeConstructor };
  };
  return sdkWindow.kakao?.Postcode ?? sdkWindow.daum?.Postcode;
}

let loading: Promise<PostcodeConstructor> | undefined;
export function loadPostcode(): Promise<PostcodeConstructor> {
  const existing = postcodeConstructor();
  if (existing) return Promise.resolve(existing);
  if (loading) return loading;
  loading = new Promise<PostcodeConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = POSTCODE_SCRIPT_URL;
    script.async = true;
    const fail = () => {
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      script.remove();
      reject(
        new Error('주소 검색을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'),
      );
    };
    const timer = window.setTimeout(fail, POSTCODE_LOAD_TIMEOUT_MS);
    script.onerror = fail;
    script.onload = () => {
      const Postcode = postcodeConstructor();
      if (!Postcode) return fail();
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      resolve(Postcode);
    };
    document.head.append(script);
  }).catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function selectedAddress(data: PostcodeResult): SelectedAddress {
  let address = data.userSelectedType === 'R' ? data.roadAddress : data.jibunAddress;
  address ||= data.address;
  if (data.userSelectedType === 'R') {
    const extra = [
      /[동로가]$/.test(data.bname) ? data.bname : '',
      data.apartment === 'Y' ? data.buildingName : '',
    ].filter(Boolean);
    if (extra.length) address += ` (${extra.join(', ')})`;
  }
  return { postalCode: data.zonecode, address };
}
