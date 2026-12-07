import { content } from '../content';

export default function MaintenanceMode() {
  return (
    <main className="maintenance-screen maintenance-demo">
      <span className="maintenance-demo-word">{content.maintenanceText}</span>
    </main>
  );
}
