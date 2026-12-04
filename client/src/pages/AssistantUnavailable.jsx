import { Link } from 'react-router-dom';
import { FilePlus2, FileText } from 'lucide-react';
import Button from '../components/Button';
import Card from '../components/Card';
import PageHeader from '../components/PageHeader';
import AiStatusIndicator from '../components/ai/AiStatusIndicator';

export default function AssistantUnavailable() {
  return <div><PageHeader title="AI assistance for your agreement." description="Choose an agreement to get help with its questions and reviewed clauses." actions={<AiStatusIndicator/>}/>
    <Card className="p-6 sm:p-8"><h2 className="text-sm font-semibold">Start with your agreement</h2><p className="mt-3 text-sm leading-6">Open a draft’s questionnaire for guided intake. AI can propose values from your messages; review and confirm each suggestion before saving. In the preview, you can request a plain-language explanation of a reviewed clause.</p><p className="mt-3 text-sm leading-6">AI assistance is optional. You can fill answers, validate and generate a document manually when the model service is unavailable. Template rules and reviewed wording determine the agreement.</p><p className="mt-3 text-xs leading-5">AI explanations are informational and do not replace advice from a qualified advocate.</p><div className="mt-6 flex flex-wrap gap-3"><Button as={Link} to="/documents/new"><FilePlus2 size={14}/> Create an agreement</Button><Button as={Link} to="/documents" variant="outline"><FileText size={14}/> Open my documents</Button></div></Card>
  </div>;
}
