import torch, torch.nn as nn, torch.nn.functional as F
from net4 import feats, R
class Net(nn.Module):
    """the same shape as the last round's, as wide as asked"""
    def __init__(s, D=112, H=112, drop=.2):
        super().__init__(); s.i = nn.Linear(11 + R * R, D); s.c = nn.Conv1d(D, D, 5, stride=2, padding=2); s.g1 = nn.GRU(D, H, batch_first=True, bidirectional=True); s.g2 = nn.GRU(2 * H, H, batch_first=True, bidirectional=True); s.o = nn.Linear(2 * H, 38); s.drop = nn.Dropout(drop)
    def forward(s, f, L):
        x = F.relu(s.i(f)); x = F.relu(s.c(x.transpose(1, 2))).transpose(1, 2); x = s.g1(s.drop(x))[0]; x = s.g2(s.drop(x))[0]; return s.o(s.drop(x)), (L + 1) // 2
