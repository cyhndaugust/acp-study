// 仅定位题干与选项中明确出现的概念；不生成答案或选项理由。
export const conceptHints = [
  {
    "id": "lora",
    "term": "LoRA 微调",
    "pattern": "LoRA|LORA|低秩|lora_rank|lora.rank"
  },
  {
    "id": "finetune",
    "term": "微调（Fine-tuning）",
    "pattern": "微调|Fine.?tun|全参|全参数"
  },
  {
    "id": "distill",
    "term": "知识蒸馏",
    "pattern": "蒸馏|distill|教师模型|学生模型"
  },
  {
    "id": "rag",
    "term": "RAG（检索增强生成）",
    "pattern": "\\bRAG\\b|检索增强|检索生成"
  },
  {
    "id": "embedding",
    "term": "Embedding（嵌入向量）",
    "pattern": "Embedding|向量化|嵌入模型|文本向量|text-embedding|OpenAIEmbedding|DashScopeEmbedding"
  },
  {
    "id": "chunk",
    "term": "文本切片（Chunk）",
    "pattern": "切片|分块|分段|切分|分割|chunk|Splitter"
  },
  {
    "id": "overlap",
    "term": "切片重叠（Chunk overlap）",
    "pattern": "重叠|overlap|滑动窗口|SentenceWindow"
  },
  {
    "id": "parse",
    "term": "文档解析与 OCR",
    "pattern": "解析|OCR|扫描|PDF|Word|Excel|DashScopeParse|两栏|分栏"
  },
  {
    "id": "retrieval",
    "term": "检索召回",
    "pattern": "召回|检索|retriev|similarity_top_k|Top.K|Top-K"
  },
  {
    "id": "topk",
    "term": "similarity_top_k",
    "pattern": "similarity_top_k|召回.*数量|召回.*数目|top.k"
  },
  {
    "id": "threshold",
    "term": "相似度阈值",
    "pattern": "相似度阈值|similarity_cutoff|SimilarityPostprocessor|相似性阈值"
  },
  {
    "id": "rerank",
    "term": "Rerank（重排序）",
    "pattern": "重排|重排序|rerank|top_n|DepthScopeRank|DashScopeRerank"
  },
  {
    "id": "metadata",
    "term": "元数据与标签过滤",
    "pattern": "元数据|标签|metadata|extract_tags|同名|法务接口人|部门.*过滤"
  },
  {
    "id": "rewrite",
    "term": "查询改写",
    "pattern": "问题改写|查询改写|新query|新的query|CondenseQuestion|HyDE|多跳|多步骤查询|子问题"
  },
  {
    "id": "hyde",
    "term": "HyDE",
    "pattern": "HyDE|假设.*文档"
  },
  {
    "id": "graphrag",
    "term": "GraphRAG",
    "pattern": "GraphRAG|知识图谱|实体.*关系"
  },
  {
    "id": "vectorstore",
    "term": "向量存储与索引",
    "pattern": "向量存储|向量数据库|FAISS|Chroma|Milvus|内存.*存储|云服务.*存储|存储索引"
  },
  {
    "id": "persist",
    "term": "索引持久化",
    "pattern": "持久化|persist|load_index|StorageContext|加载.*索引|保存.*索引|本地索引"
  },
  {
    "id": "cosine",
    "term": "余弦相似度",
    "pattern": "余弦|cosine|点积|np.dot|linalg.norm"
  },
  {
    "id": "llamaindex",
    "term": "LlamaIndex",
    "pattern": "Llama.?Index|VectorStoreIndex|SimpleDirectoryReader|as_query_engine|query_engine|NodeParser"
  },
  {
    "id": "bm25",
    "term": "关键词与混合检索",
    "pattern": "BM25|混合检索|关键词检索|稠密|稀疏"
  },
  {
    "id": "prompt",
    "term": "提示词（Prompt）",
    "pattern": "提示词|Prompt|user_query|prompt_template"
  },
  {
    "id": "delimiter",
    "term": "分隔符与指令边界",
    "pattern": "分隔符|chat_history|XML|<<|<<<|<--|【】|分隔|开闭标签"
  },
  {
    "id": "context",
    "term": "上下文窗口",
    "pattern": "上下文|Context|超长|输入长度|历史对话|对话历史|参考信息|私域知识"
  },
  {
    "id": "role",
    "term": "角色（Role）",
    "pattern": "\\bRole\\b|角色|扮演|专家身份"
  },
  {
    "id": "audience",
    "term": "受众（Audience）",
    "pattern": "受众|Audience|小学生|高中生|儿童|阅读习惯|阅读水平|老年"
  },
  {
    "id": "goal",
    "term": "任务目标（Object / Purpose）",
    "pattern": "\\bObject\\b|Purpose|任务目标|任务描述|需求描述|目标要素"
  },
  {
    "id": "format",
    "term": "输出格式与 JSON Schema",
    "pattern": "JSON|输出格式|Output.?Format|结构化|Schema|字段|枚举|Pydantic"
  },
  {
    "id": "fewshot",
    "term": "Few-shot（少样本提示）",
    "pattern": "Few.?shot|少样本|样例|示例|Sample"
  },
  {
    "id": "zeroshot",
    "term": "Zero-shot（零样本提示）",
    "pattern": "Zero.?shot|零样本"
  },
  {
    "id": "cot",
    "term": "CoT（思维链提示）",
    "pattern": "思维链|Chain.of.Thought|\\bCoT\\b|逐步推理|分步推导|蜗牛"
  },
  {
    "id": "template",
    "term": "提示词模板",
    "pattern": "模板|Template|context_str|query_str|custom_prompt|system_message"
  },
  {
    "id": "translate",
    "term": "术语约束与翻译",
    "pattern": "翻译|缩写|术语|NSC|英译|英文到中文|译文"
  },
  {
    "id": "summarize",
    "term": "摘要与忠实改写",
    "pattern": "摘要|总结|润色|改写|录音稿|审阅|校对"
  },
  {
    "id": "temperature",
    "term": "temperature（温度）",
    "pattern": "temperature|温度"
  },
  {
    "id": "top-p",
    "term": "top_p（核采样）",
    "pattern": "top[_ -]?p|核采样"
  },
  {
    "id": "seed",
    "term": "seed（随机种子）",
    "pattern": "\\bseed\\b|随机种子|完全一致|可复现"
  },
  {
    "id": "penalty",
    "term": "重复惩罚",
    "pattern": "presence_penalty|frequency_penalty|重复惩罚|重复内容"
  },
  {
    "id": "token",
    "term": "Token（词元）",
    "pattern": "Token|词元|分词|tokeniz|pad_sequences|padding|truncating"
  },
  {
    "id": "autoregressive",
    "term": "自回归生成",
    "pattern": "自回归|下一个词|下一个Token|next.token|停止输出|EOS|结束标记|自注意力|Transformer"
  },
  {
    "id": "stream",
    "term": "流式输出",
    "pattern": "流式|stream|首字|首Token|等待.*回复|感知.*响应"
  },
  {
    "id": "batch",
    "term": "Batch API 与异步任务",
    "pattern": "BatchAPI|Batch.API|批量处理|批处理|离线报告|异步"
  },
  {
    "id": "api",
    "term": "API 与 SDK",
    "pattern": "\\bAPI\\b|SDK|HTTPStatus|status_code|chat.completions|调用接口|模型接口|接口返回|响应字段"
  },
  {
    "id": "apikey",
    "term": "API Key",
    "pattern": "API.?Key|API_KEY|api_key|DASHSCOPE_API_KEY|密钥"
  },
  {
    "id": "tool",
    "term": "Function Calling（工具调用）",
    "pattern": "Function.Calling|Tool.Calling|工具|函数调用|插件|tool_calls|submit_tool|forward_and_submit"
  },
  {
    "id": "description",
    "term": "工具 description",
    "pattern": "description|工具描述|工具.*说明"
  },
  {
    "id": "intent",
    "term": "意图识别与路由",
    "pattern": "意图|路由|ask_llm_route|classify_intent|intent_counts|user.intent"
  },
  {
    "id": "agent",
    "term": "Agent（智能体）",
    "pattern": "Agent|智能体|ReAct|自主规划"
  },
  {
    "id": "multiagent",
    "term": "多 Agent 协作",
    "pattern": "多Agent|多.Agent|多智能体|Multi.Agent|AutoGen|规划Agent|子Agent|共享|通信|协同"
  },
  {
    "id": "workflow",
    "term": "工作流",
    "pattern": "工作流|workflow|流水线|分支|并行|HITL|人机协作|Mixture.of.Agents"
  },
  {
    "id": "assistant",
    "term": "Assistant / Thread / Message / Run",
    "pattern": "Assistant.?API|AssistantAPI|\\bThread\\b|thread_id|self.thread|\\bMessage\\b|\\bRun\\b|Runs\\.|assistant_id|run_status|APIAssistantAgent"
  },
  {
    "id": "memory",
    "term": "对话记忆",
    "pattern": "记忆|Memory|多轮|历史|messages|滚动摘要|遗忘|上下文缓存"
  },
  {
    "id": "hallucination",
    "term": "幻觉（Hallucination）",
    "pattern": "幻觉|编造|不存在|虚构|错误事实"
  },
  {
    "id": "pretrain",
    "term": "预训练与 SFT",
    "pattern": "预训练|Pre.training|SFT|监督微调|海量数据|大模型.*特点"
  },
  {
    "id": "rlhf",
    "term": "RLHF（人类反馈强化学习）",
    "pattern": "RLHF|人类反馈|人类偏好|强化学习"
  },
  {
    "id": "loss",
    "term": "损失函数（Loss）",
    "pattern": "损失|\\bloss\\b|Loss.function|Cost.function|criterion"
  },
  {
    "id": "lr",
    "term": "学习率（learning_rate）",
    "pattern": "学习率|learning_rate|梯度下降|更新幅度|optimizer"
  },
  {
    "id": "batchsize",
    "term": "batch_size（批量大小）",
    "pattern": "batch.?size|批量大小|批次大小|每次迭代|per_device_train"
  },
  {
    "id": "epoch",
    "term": "epoch（训练轮次）",
    "pattern": "epoch|训练轮|迭代次数|num_train_epochs"
  },
  {
    "id": "overfit",
    "term": "过拟合与欠拟合",
    "pattern": "过拟合|欠拟合|验证.*上升|训练状态|收敛|梯度消失"
  },
  {
    "id": "earlystop",
    "term": "早停与检查点",
    "pattern": "早停|early.stop|checkpoint|检查点|最佳模型|最佳.*权重"
  },
  {
    "id": "dataset",
    "term": "训练集、验证集与测试集",
    "pattern": "数据集|训练集|验证集|测试集|训练数据|训练样本|标注数据|数据泄漏"
  },
  {
    "id": "quant",
    "term": "量化（Quantization）",
    "pattern": "(?<!向)量化|INT8|INT4|FP16|FP32|低精度|模型压缩|模型体积"
  },
  {
    "id": "gpu",
    "term": "GPU 与显存",
    "pattern": "GPU|显存|CUDA|OOM|batchsize|硬件资源"
  },
  {
    "id": "parallel",
    "term": "并行与分布式",
    "pattern": "并行|分布式|NCCL|All.?Reduce|模型并行|数据并行|负载均衡"
  },
  {
    "id": "deploy",
    "term": "模型部署与服务",
    "pattern": "部署|推理服务|vLLM|EAS|ECS|容器|ECI|PAI|Studio|DSW|ModelScope"
  },
  {
    "id": "cache",
    "term": "缓存与成本优化",
    "pattern": "缓存|成本|节约|节省|小模型|大小模型|复用|资源浪费"
  },
  {
    "id": "latency",
    "term": "延迟、吞吐与 QPS",
    "pattern": "延迟|响应速度|性能|吞吐|QPS|等待时间|响应时间|每秒"
  },
  {
    "id": "observability",
    "term": "日志、监控与可观测性",
    "pattern": "日志|监控|告警|链路|可观测|trace|状态码|超时|限流|重试|服务异常|运行异常|调用异常|容灾|降级"
  },
  {
    "id": "oss",
    "term": "OSS（对象存储）",
    "pattern": "\\bOSS\\b|对象存储|存储桶|上传文件|上传.*图片"
  },
  {
    "id": "fc",
    "term": "FC（函数计算）",
    "pattern": "\\bFC\\b|函数计算|触发器|事件通知"
  },
  {
    "id": "evaluation",
    "term": "自动化评测",
    "pattern": "评测|评估|测评|评价指标|评分|业务专家|人工复核|满意度|用户反馈"
  },
  {
    "id": "ragas",
    "term": "Ragas",
    "pattern": "Ragas|RAGAS|evaluate|to_pandas|Dataset.from_dict|data_samples|langchainLLM"
  },
  {
    "id": "faithfulness",
    "term": "Faithfulness（忠实性）",
    "pattern": "faithfulness|忠实性|上下文.*支持|证据.*支持"
  },
  {
    "id": "context-recall",
    "term": "Context Recall（上下文召回）",
    "pattern": "context[_ ]?recall|检索召回率"
  },
  {
    "id": "context-precision",
    "term": "Context Precision（上下文精度）",
    "pattern": "context[_ ]?precision|检索精确率|上下文精确"
  },
  {
    "id": "correctness",
    "term": "Answer Correctness（答案正确性）",
    "pattern": "answer[_ ]?correctness|事实准确度|事实准确性|观点列表|ground_truth"
  },
  {
    "id": "relevancy",
    "term": "Answer Relevancy（答案相关性）",
    "pattern": "answer[_ ]?relev|回答.*相关性|切题"
  },
  {
    "id": "f1",
    "term": "Precision、Recall 与 F1",
    "pattern": "\\bF1\\b|\\bTP\\b|\\bFP\\b|\\bFN\\b|ROUGE|准确率"
  },
  {
    "id": "pii",
    "term": "PII、脱敏与匿名化",
    "pattern": "PII|脱敏|匿名|假名|隐私|敏感|个人信息|手机号|身份证|数据最小化"
  },
  {
    "id": "rbac",
    "term": "RBAC 与知识库访问控制",
    "pattern": "RBAC|权限|授权|越权|访问控制|租户|ACL"
  },
  {
    "id": "injection",
    "term": "提示词注入",
    "pattern": "注入|越狱|恶意|攻击|安全策略|安全规则|忽略.*指令|安全网关"
  },
  {
    "id": "moderation",
    "term": "内容安全护栏",
    "pattern": "内容安全|过滤|拦截|关键词|护栏|风险内容|合规扫描|营销.*表达"
  },
  {
    "id": "tee",
    "term": "TEE 与远程证明",
    "pattern": "TEE|机密计算|可信执行|远程证明|root|硬件生成|运行时数据|同态加密|多方计算"
  },
  {
    "id": "encryption",
    "term": "静态、传输和使用中加密",
    "pattern": "加密|HTTPS|TLS|KMS|密钥管理|安全组"
  },
  {
    "id": "compliance",
    "term": "合规、备案与责任",
    "pattern": "备案|合规|监管|版权|知识产权|法律责任|用户.*负责|强制性"
  },
  {
    "id": "multimodal",
    "term": "多模态",
    "pattern": "多模态|跨模态|图文|时空一致|模态对齐|视频.*理解"
  },
  {
    "id": "vision",
    "term": "视觉理解与图像生成",
    "pattern": "图像|图片|视觉|Qwen.VL|文生图|图像生成|抠图|3D"
  },
  {
    "id": "asr",
    "term": "ASR（语音识别）",
    "pattern": "ASR|语音识别|语音转文字|语音转写|听悟|录音"
  },
  {
    "id": "tts",
    "term": "TTS（语音合成）",
    "pattern": "TTS|语音合成|CosyVoice|配音|韵律|机械音|自然语音|音色|断句"
  },
  {
    "id": "video",
    "term": "视频与数字人",
    "pattern": "视频|数字人|虚拟主播|虚拟偶像|表情|动作捕捉|ffmpeg|moviepy|分镜|剪辑|饱和度|对比度"
  },
  {
    "id": "gui",
    "term": "交互设计与 GUI 自动化",
    "pattern": "交互设计|\\bUI\\b|\\bGUI\\b|按钮|触控|无障碍|老年|网页操作|锚点点击"
  },
  {
    "id": "industry",
    "term": "行业应用与专业复核",
    "pattern": "医疗|金融|法律|教育|旅游|景区|个性化|普惠"
  },
  {
    "id": "ml",
    "term": "机器学习任务类型",
    "pattern": "机器学习|聚类|回归|分类|NLP|深度学习|自然语言处理|分类算法"
  },
  {
    "id": "python",
    "term": "程序校验与数据处理",
    "pattern": "Python|正则|re\\.|列表|字典|DataFrame|pandas|numpy|函数|代码|intent_counts|sensitive_words"
  },
  {
    "id": "mcp",
    "term": "MCP（模型上下文协议）",
    "pattern": "MCP|标准协议"
  },
  {
    "id": "pruning",
    "term": "模型剪枝（Pruning）",
    "pattern": "剪枝|Pruning"
  },
  {
    "id": "bleu",
    "term": "BLEU",
    "pattern": "BLEU"
  },
  {
    "id": "rouge",
    "term": "ROUGE",
    "pattern": "ROUGE"
  },
  {
    "id": "mmlu",
    "term": "MMLU",
    "pattern": "MMLU"
  },
  {
    "id": "perplexity",
    "term": "困惑度（Perplexity）",
    "pattern": "Perplexity|困惑度"
  },
  {
    "id": "nccl",
    "term": "NCCL",
    "pattern": "NCCL|All.Reduce"
  },
  {
    "id": "adagrad",
    "term": "Adagrad 与自适应优化器",
    "pattern": "Adagrad|RMSProp|AdamW|\\bAdam\\b|\\bSGD\\b"
  },
  {
    "id": "tfidf",
    "term": "TF-IDF",
    "pattern": "TF.IDF"
  },
  {
    "id": "sql",
    "term": "SQL 与确定性计算",
    "pattern": "SQL|计算引擎|计算器|求和"
  },
  {
    "id": "tokenizer",
    "term": "Tokenizer 与序列补齐",
    "pattern": "Tokenizer|tokenizer|texts_to_sequences|pad_sequences|padding"
  },
  {
    "id": "trie",
    "term": "字典树（Trie）",
    "pattern": "字典树|Trie"
  },
  {
    "id": "license",
    "term": "开源许可证（License）",
    "pattern": "License|许可证|开源协议"
  }
];
