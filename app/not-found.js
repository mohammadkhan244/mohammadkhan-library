import { copy } from '../data/copy';

export const metadata = {
  title: 'Not found · Mohammad Khan',
};

export default function NotFound() {
  return (
    <main className="fd-not-found">
      <h1 className="fd-not-found-h1">{copy.notFound}</h1>
      <a href="/" className="fd-btn-outlined">Back to the library →</a>
    </main>
  );
}
